import { isValidISODate, shiftISODate } from '../lib/format';

interface Props {
  /** Текущая дата сравнения (yyyy-MM-dd). */
  value: string;
  /** Сегодняшняя дата в часовом поясе города. */
  todayISO: string;
  onChange: (dateISO: string | null) => void;
}

export function DayPicker({ value, todayISO, onChange }: Props) {
  const isToday = value === todayISO;

  return (
    <div className="day-picker">
      <div className="day-picker-label">Дата сравнения</div>
      <div className="day-picker-row">
        <div className="day-picker-nav">
          <button
            type="button"
            className="day-picker-step"
            aria-label="Предыдущий день"
            onClick={() => onChange(shiftISODate(value, -1))}
          >
            ‹
          </button>
          <input
            type="date"
            className="day-picker-input"
            aria-label="Выберите дату сравнения"
            value={value}
            onChange={(e) => {
              const next = e.target.value;
              if (isValidISODate(next)) {
                onChange(next === todayISO ? null : next);
              }
            }}
          />
          <button
            type="button"
            className="day-picker-step"
            aria-label="Следующий день"
            onClick={() => onChange(shiftISODate(value, 1))}
          >
            ›
          </button>
        </div>
        <button
          type="button"
          className={isToday ? 'day-picker-today active' : 'day-picker-today'}
          disabled={isToday}
          onClick={() => onChange(null)}
        >
          Сегодня
        </button>
        {!isToday && (
          <span className="day-picker-hint">
            Сравниваем выбранную дату, а не сегодняшнюю
          </span>
        )}
      </div>
    </div>
  );
}
