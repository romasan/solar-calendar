import { useEffect, useMemo, useState } from 'react';
import type { City, Metric } from '../types';
import type { DayResult } from '../lib/astronomy';
import { computeDaysForYear, findTodayIndex, localToday } from '../lib/astronomy';
import { findAllMatches } from '../lib/matcher';
import type { MetricResult } from '../lib/matcher';
import { getCachedDays, setCachedDays } from '../lib/cache';

export interface SolarData {
  year: number;
  /** Сегодняшняя дата в часовом поясе города (yyyy-MM-dd). */
  todayISO: string;
  /** Дата, для которой выполняется сравнение: выбранная пользователем или сегодня. */
  baseISO: string;
  /** Индекс базовой даты в массиве дней года. */
  todayIndex: number;
  days: DayResult[];
  /** Данные базовой даты. */
  today: DayResult;
  /** Истина, если базовая дата совпадает с сегодняшней. */
  isToday: boolean;
}

export function useSolarCalendar(city: City | null, toleranceSec: number, selectedDate: string | null) {
  const [data, setData] = useState<SolarData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!city) {
      setData(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    // Откладываем тяжёлый расчёт, чтобы интерфейс успел отрисовать спиннер.
    const timer = setTimeout(() => {
      try {
        const local = localToday(city.timezone);
        const baseISO = selectedDate ?? local.todayISO;
        const year = Number(baseISO.slice(0, 4));
        if (!Number.isFinite(year)) {
          throw new Error('Некорректная выбранная дата.');
        }
        let days = getCachedDays(city.latitude, city.longitude, city.timezone, year);
        if (!days) {
          days = computeDaysForYear(city.latitude, city.longitude, city.timezone, year);
          setCachedDays(city.latitude, city.longitude, city.timezone, year, days);
        }
        const todayIndex = findTodayIndex(days, baseISO);
        if (cancelled) return;
        if (todayIndex < 0) {
          setError('Не удалось определить выбранную дату в часовом поясе города.');
          setData(null);
          return;
        }
        setData({
          year,
          todayISO: local.todayISO,
          baseISO,
          todayIndex,
          days,
          today: days[todayIndex],
          isToday: baseISO === local.todayISO,
        });
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Не удалось выполнить расчёт.');
          setData(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 20);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [city, selectedDate]);

  const metricResults = useMemo<Record<Metric, MetricResult> | null>(() => {
    if (!data) return null;
    return findAllMatches(data.days, data.todayIndex, toleranceSec);
  }, [data, toleranceSec]);

  return { data, metricResults, loading, error };
}
