import { useState } from 'react';
import { IChevron } from './Icons';

const DOW = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

/** YYYY-MM-DD built by hand — toISOString() shifts the day in half the world. */
const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const todayIso = () => { const n = new Date(); return iso(n.getFullYear(), n.getMonth(), n.getDate()); };

/**
 * Pick-up and return, on a calendar that shows what is already taken instead
 * of refusing the dates after they have been typed in. Days another booking
 * holds are red and unpickable; everything else is fair game, so two people
 * can hire the same car in the same week as long as the days do not collide.
 *
 * While a pick-up day is chosen and a return is not, anything on the far side
 * of the next taken day is greyed out — you cannot select a range that would
 * have to jump over somebody else's booking.
 */
export default function DateRangePicker({ from, to, blocked = [], onPick, disabled, minDays = 1, maxDays = null }) {
  const start = from ? new Date(`${from}T00:00:00`) : new Date();
  const [cursor, setCursor] = useState({ y: start.getFullYear(), m: start.getMonth() });

  const taken = new Set(blocked);
  const now = todayIso();

  // With a pick-up chosen but no return yet, the hire cannot run past the next
  // taken day — so that is where selectable days stop.
  const ceiling = (() => {
    if (!from || to) return null;
    const d = new Date(`${from}T00:00:00`);
    for (let i = 1; i <= 180; i += 1) {
      d.setDate(d.getDate() + 1);
      const day = iso(d.getFullYear(), d.getMonth(), d.getDate());
      if (taken.has(day)) return day;   // the return day may be this one, not past it
    }
    return null;
  })();

  const limit = (() => {
    if (!from || to || !maxDays) return ceiling;
    const d = new Date(`${from}T00:00:00`);
    d.setDate(d.getDate() + Number(maxDays));
    const capped = iso(d.getFullYear(), d.getMonth(), d.getDate());
    return ceiling && ceiling < capped ? ceiling : capped;
  })();

  const state = (day) => {
    if (day < now) return 'past';
    if (taken.has(day)) return 'taken';
    if (from && !to && day <= from) return day === from ? 'edge' : 'off';
    if (from && !to && limit && day > limit) return 'off';
    if (from && to) {
      if (day === from || day === to) return 'edge';
      if (day > from && day < to) return 'span';
    }
    return 'free';
  };

  const click = (day) => {
    if (disabled) return;
    const s = state(day);
    if (s === 'past' || s === 'taken' || s === 'off') return;
    if (!from || to || day <= from) { onPick(day, ''); return; }
    onPick(from, day);
  };

  const shift = (by) => setCursor(({ y, m }) => {
    const d = new Date(y, m + by, 1);
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const first = new Date(cursor.y, cursor.m, 1);
  const pad = (first.getDay() + 6) % 7;                       // Monday-first
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = [...Array(pad).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];

  const canGoBack = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}` > now.slice(0, 7);

  return (
    <div className={`cal${disabled ? ' off' : ''}`}>
      <div className="cal-top">
        <button type="button" className="cal-nav" onClick={() => shift(-1)} disabled={!canGoBack}
          aria-label="Previous month" style={{ transform: 'rotate(180deg)' }}><IChevron /></button>
        <span className="cal-month">{MONTHS[cursor.m]} {cursor.y}</span>
        <button type="button" className="cal-nav" onClick={() => shift(1)} aria-label="Next month"><IChevron /></button>
      </div>

      <div className="cal-grid cal-dow">
        {DOW.map((d) => <span key={d}>{d}</span>)}
      </div>

      <div className="cal-grid">
        {cells.map((d, i) => {
          if (d === null) return <span key={`pad${i}`} />;
          const day = iso(cursor.y, cursor.m, d);
          const s = state(day);
          return (
            <button
              key={day}
              type="button"
              className={`cal-day ${s}`}
              onClick={() => click(day)}
              disabled={disabled || s === 'past' || s === 'taken' || s === 'off'}
              aria-label={s === 'taken' ? `${day} — already booked` : day}
              title={s === 'taken' ? 'Already booked' : undefined}
            >
              {d}
            </button>
          );
        })}
      </div>

      <div className="cal-key">
        <span><i className="cal-dot free" />Available</span>
        <span><i className="cal-dot taken" />Already booked</span>
        <span className="cal-hint">
          {!from ? 'Pick your pick-up day'
            : !to ? 'Now pick the day you bring it back'
            : `${minDays} day minimum`}
        </span>
      </div>
    </div>
  );
}
