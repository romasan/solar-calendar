import { useMemo, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { SolarData } from '../hooks/useSolarCalendar';
import type { DayResult } from '../lib/astronomy';
import {
  formatDateShortRu,
  formatDuration,
  formatTimeOfDay,
  MONTHS_SHORT_RU,
} from '../lib/format';

const W = 760;
const H = 270;
const PAD = { l: 56, r: 16, t: 24, b: 34 };
const PLOT_W = W - PAD.l - PAD.r;
const PLOT_H = H - PAD.t - PAD.b;

type ChartKind = 'times' | 'daylength';

function niceScale(minRaw: number, maxRaw: number): { lo: number; hi: number; ticks: number[] } {
  let min = minRaw;
  let max = maxRaw;
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 24;
  }
  if (max - min < 1) {
    min -= 0.5;
    max += 0.5;
  }
  min = Math.max(0, min - 0.4);
  max = Math.min(24, max + 0.4);
  const rawStep = (max - min) / 4;
  const candidates = [0.5, 1, 2, 3, 4, 6, 12];
  const step = candidates.find((s) => s >= rawStep) ?? 12;
  let lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (lo < 0) lo = 0;
  if (hi > 24) hi = 24;
  if (hi - lo < step) hi = Math.min(24, lo + step);
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-6; t += step) ticks.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks };
}

function formatHourTick(h: number): string {
  const totalMin = Math.round(h * 60);
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

function formatHoursTick(h: number): string {
  return String(Math.round(h * 10) / 10).replace('.', ',') + ' ч';
}

interface ChartProps {
  kind: ChartKind;
  data: SolarData;
  onSelectDate: (iso: string) => void;
}

function YearChart({ kind, data, onSelectDate }: ChartProps) {
  const { days, todayIndex, baseISO } = data;
  const n = days.length;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const scale = useMemo(() => {
    const values: number[] = [];
    if (kind === 'daylength') {
      for (const d of days) values.push(d.dayLengthSec / 3600);
    } else {
      for (const d of days) {
        if (d.sunriseSec !== null) values.push(d.sunriseSec / 3600);
        if (d.sunsetSec !== null) values.push(d.sunsetSec / 3600);
      }
    }
    return niceScale(Math.min(...values), Math.max(...values));
  }, [days, kind]);

  const xAt = (i: number): number => PAD.l + (n <= 1 ? 0.5 : i / (n - 1)) * PLOT_W;
  const yAt = (h: number): number =>
    PAD.t + PLOT_H - ((h - scale.lo) / (scale.hi - scale.lo)) * PLOT_H;

  const paths = useMemo(() => {
    const build = (get: (d: DayResult) => number | null): string => {
      let s = '';
      let pen = false;
      for (let i = 0; i < days.length; i += 1) {
        const h = get(days[i]);
        if (h === null || !Number.isFinite(h)) {
          pen = false;
          continue;
        }
        const px = PAD.l + (days.length <= 1 ? 0.5 : i / (days.length - 1)) * PLOT_W;
        const py = PAD.t + PLOT_H - ((h - scale.lo) / (scale.hi - scale.lo)) * PLOT_H;
        s += (pen ? ' L' : ' M') + px.toFixed(1) + ' ' + py.toFixed(1);
        pen = true;
      }
      return s.trim();
    };
    return {
      sunrise: build((d) => (d.sunriseSec === null ? null : d.sunriseSec / 3600)),
      sunset: build((d) => (d.sunsetSec === null ? null : d.sunsetSec / 3600)),
      daylength: build((d) => d.dayLengthSec / 3600),
    };
  }, [days, scale]);

  const monthMarks = useMemo(
    () =>
      days
        .map((d, i) => ({ d, i }))
        .filter((o) => o.d.dateISO.endsWith('-01'))
        .map((o) => ({
          i: o.i,
          label: MONTHS_SHORT_RU[Number(o.d.dateISO.slice(5, 7)) - 1],
        })),
    [days],
  );

  const indexFromEvent = (e: ReactPointerEvent<SVGSVGElement>): number | null => {
    const svg = e.currentTarget;
    const ctm = svg.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const loc = pt.matrixTransform(ctm.inverse());
    const ratio = (loc.x - PAD.l) / PLOT_W;
    const clamped = Math.max(0, Math.min(1, ratio));
    return Math.round(clamped * (n - 1));
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    setHoverIdx(indexFromEvent(e));
  };

  const handleClick = (e: ReactPointerEvent<SVGSVGElement>) => {
    const idx = indexFromEvent(e);
    if (idx !== null && days[idx]) onSelectDate(days[idx].dateISO);
  };

  const handleKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = hoverIdx ?? todayIndex;
    const next = Math.max(0, Math.min(n - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1)));
    if (next !== todayIndex) onSelectDate(days[next].dateISO);
  };

  const selectedDay = days[todayIndex];
  const selectedX = xAt(todayIndex);
  const hoverDay = hoverIdx !== null ? days[hoverIdx] : null;
  const hoverX = hoverIdx !== null ? xAt(hoverIdx) : 0;

  const selectedY = (day: DayResult): number[] => {
    if (kind === 'daylength') return [yAt(day.dayLengthSec / 3600)];
    const ys: number[] = [];
    if (day.sunriseSec !== null) ys.push(yAt(day.sunriseSec / 3600));
    if (day.sunsetSec !== null) ys.push(yAt(day.sunsetSec / 3600));
    return ys;
  };

  const selectedYs = selectedDay ? selectedY(selectedDay) : [];

  let tipPos = 'center';
  if (hoverX < 140) tipPos = 'left';
  else if (hoverX > W - 140) tipPos = 'right';

  return (
    <div className="chart-card">
      <div className="chart-head">
        <h3 className="chart-title">
          {kind === 'times' ? 'Восход и закат' : 'Продолжительность дня'}
        </h3>
        <div className="chart-meta">
          {kind === 'times' ? (
            <span className="chart-legend">
              <i className="chart-dot-mark sunrise" /> Восход
              <i className="chart-dot-mark sunset" /> Закат
            </span>
          ) : (
            <span className="chart-legend">
              <i className="chart-dot-mark daylength" /> Длительность дня
            </span>
          )}
          <span className="chart-selected-badge" title="Выбранная дата">
            {formatDateShortRu(baseISO)}
          </span>
        </div>
      </div>

      <div className="chart-plot">
        <svg
          className="chart-svg"
          viewBox={'0 0 ' + W + ' ' + H}
          role="img"
          tabIndex={0}
          aria-label={
            (kind === 'times' ? 'График времени восхода и заката' : 'График продолжительности светового дня') +
            ' за год. Нажмите на день, чтобы выбрать дату; стрелки влево и вправо переключают дни.'
          }
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverIdx(null)}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
        >
          {scale.ticks.map((t) => (
            <g key={'tick-' + t}>
              <line
                className="chart-grid-line"
                x1={PAD.l}
                x2={W - PAD.r}
                y1={yAt(t)}
                y2={yAt(t)}
              />
              <text
                className="chart-axis-text"
                x={PAD.l - 8}
                y={yAt(t) + 4}
                textAnchor="end"
              >
                {kind === 'times' ? formatHourTick(t) : formatHoursTick(t)}
              </text>
            </g>
          ))}

          {monthMarks.map((m) => (
            <g key={'month-' + m.i}>
              <line
                className="chart-month-line"
                x1={xAt(m.i)}
                x2={xAt(m.i)}
                y1={PAD.t}
                y2={PAD.t + PLOT_H}
              />
              <text
                className="chart-axis-text"
                x={xAt(m.i)}
                y={H - 10}
                textAnchor="middle"
              >
                {m.label}
              </text>
            </g>
          ))}

          {kind === 'times' ? (
            <>
              <path className="chart-line sunrise" d={paths.sunrise} />
              <path className="chart-line sunset" d={paths.sunset} />
            </>
          ) : (
            <path className="chart-line daylength" d={paths.daylength} />
          )}

          {selectedDay && (
            <g>
              <line
                className="chart-selected-line"
                x1={selectedX}
                x2={selectedX}
                y1={PAD.t}
                y2={PAD.t + PLOT_H}
              />
              {selectedYs.map((sy, idx) => (
                <circle
                  key={'sel-dot-' + idx}
                  className="chart-selected-dot"
                  cx={selectedX}
                  cy={sy}
                  r={4.5}
                />
              ))}
            </g>
          )}

          {hoverDay && hoverIdx !== null && hoverIdx !== todayIndex && (
            <g>
              <line
                className="chart-hover-line"
                x1={hoverX}
                x2={hoverX}
                y1={PAD.t}
                y2={PAD.t + PLOT_H}
              />
              {selectedY(hoverDay).map((sy, idx) => (
                <circle
                  key={'hov-dot-' + idx}
                  className="chart-hover-dot"
                  cx={hoverX}
                  cy={sy}
                  r={3.5}
                />
              ))}
            </g>
          )}
        </svg>

        {hoverDay && hoverIdx !== null && (
          <div
            className={'chart-tooltip pos-' + tipPos}
            style={{ left: (hoverX / W) * 100 + '%' }}
          >
            <div className="chart-tooltip-date">{formatDateShortRu(hoverDay.dateISO)}</div>
            {kind === 'times' ? (
              <div className="chart-tooltip-row">
                <span>
                  Восход:{' '}
                  {hoverDay.sunriseSec !== null
                    ? formatTimeOfDay(hoverDay.sunriseSec)
                    : hoverDay.state === 'polar-day'
                      ? 'не заходит (полярный день)'
                      : 'не восходит (полярная ночь)'}
                </span>
                <span>
                  Закат:{' '}
                  {hoverDay.sunsetSec !== null
                    ? formatTimeOfDay(hoverDay.sunsetSec)
                    : hoverDay.state === 'polar-day'
                      ? 'не заходит (полярный день)'
                      : 'не восходит (полярная ночь)'}
                </span>
              </div>
            ) : (
              <div className="chart-tooltip-row">
                <span>День: {formatDuration(hoverDay.dayLengthSec)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface Props {
  data: SolarData;
  onSelectDate: (iso: string) => void;
}

export function YearCharts({ data, onSelectDate }: Props) {
  return (
    <section className="year-charts" aria-label="Графики за год">
      <div className="year-charts-head">
        <h2 className="year-charts-title">Год в графиках</h2>
        <p className="year-charts-hint">
          Нажмите на любой день на графике, чтобы выбрать дату. Стрелки ← и → переключают дни.
        </p>
      </div>
      <div className="chart-grid">
        <YearChart kind="times" data={data} onSelectDate={onSelectDate} />
        <YearChart kind="daylength" data={data} onSelectDate={onSelectDate} />
      </div>
    </section>
  );
}
