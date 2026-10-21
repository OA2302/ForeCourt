import { useState, useMemo, useId } from 'react';
import { compactMoney } from '../lib/money';

/**
 * What is actually happening on the platform, and where.
 *
 * Counts, not money: a tenant in naira and a tenant in pounds cannot be added
 * together, and a chart that quietly did would be worse than no chart. Value
 * appears as a figure beside it, in one currency at a time, the same way the
 * console's own "Volume transacted" tile already handles it.
 *
 * Deliberately one chart with a picker rather than a chart per dealership:
 * comparing two tenants means changing one control, not scrolling.
 *
 * Orders and hires are two series on one scale, stacked, because the question
 * "how busy was Tuesday" wants the total and the split at once. There is no
 * second axis anywhere here — two measures of different size belong in two
 * pictures, and money is the figure, not a line.
 *
 * Visitors are that second picture: a count of people, ten or a hundred times
 * the orders, so they get their own chart underneath on their own scale,
 * rather than a line squashing the bars flat. It is a line, because the
 * question there is the trend, not any one day.
 *
 * "All dealerships" leaves out the demo showrooms, and once payments are
 * live, anything paid in test mode: neither is real business.
 */

const RANGES = [
  { id: 'day', label: '24 hours', buckets: 24, ms: 3600_000 },
  { id: 'week', label: '7 days', buckets: 7, ms: 86_400_000 },
  { id: 'month', label: '30 days', buckets: 30, ms: 86_400_000 },
  { id: 'year', label: '12 months', buckets: 12, ms: null },   // months vary in length
];

const startOfHour = (t) => { const d = new Date(t); d.setMinutes(0, 0, 0); return d.getTime(); };
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const startOfMonth = (t) => { const d = new Date(t); d.setDate(1); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** The buckets a range covers, oldest first, each with its start and its label. */
function buckets(rangeId, now = Date.now()) {
  const range = RANGES.find((r) => r.id === rangeId) || RANGES[1];
  const out = [];

  if (rangeId === 'year') {
    const d = new Date(startOfMonth(now));
    d.setMonth(d.getMonth() - 11);
    for (let i = 0; i < 12; i += 1) {
      const start = d.getTime();
      d.setMonth(d.getMonth() + 1);
      out.push({ start, end: d.getTime(), label: new Date(start).toLocaleDateString('en-GB', { month: 'short' }) });
    }
    return out;
  }

  const floor = rangeId === 'day' ? startOfHour : startOfDay;
  const base = floor(now);
  for (let i = range.buckets - 1; i >= 0; i -= 1) {
    const start = base - i * range.ms;
    out.push({
      start,
      end: start + range.ms,
      label: rangeId === 'day'
        ? `${String(new Date(start).getHours()).padStart(2, '0')}`
        : new Date(start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    });
  }
  return out;
}

/** Every nth label, so an axis never writes over itself. */
const labelEvery = (n) => (n <= 8 ? 1 : n <= 14 ? 2 : n <= 24 ? 3 : 5);

/**
 * A y-axis that counts in round steps (1, 2, 5, 10 and so on) and tops out
 * just above the busiest bucket, in four steps at most, so the gridlines
 * land on numbers a person would say.
 */
export function niceScale(peak) {
  const max = Math.max(1, peak);
  const mag = 10 ** Math.floor(Math.log10(max));
  const step = [0.5, 1, 2, 5, 10].map((m) => m * mag)
    .filter((st) => st >= 1)
    .find((st) => Math.ceil(max / st) <= 4);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { top, ticks };
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const pct = (v, top) => `${Math.min(100, (v / top) * 100)}%`;
/** A tooltip at either edge opens inwards rather than off the card. */
const edge = (i, n) => (i < 2 ? ' l' : i > n - 3 ? ' r' : '');
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export default function Activity({ dealerships, orders, bookings, visits = [], live = false }) {
  const [who, setWho] = useState('all');
  const [range, setRange] = useState('month');
  const [hover, setHover] = useState(null);
  const [hoverSeen, setHoverSeen] = useState(null);

  const picked = dealerships.find((d) => d.id === who) || null;
  const realOnes = dealerships.filter((d) => !d.isDemo);
  const demoOnes = dealerships.filter((d) => d.isDemo);

  // Before the first real dealership signs up there is nothing else to show,
  // so the demo showrooms stand in, and the note says so.
  const onlyDemos = realOnes.length === 0 && demoOnes.length > 0;

  const data = useMemo(() => {
    const counted = new Set(dealerships.filter((d) => onlyDemos || !d.isDemo).map((d) => d.id));
    const mine = (r) => (who === 'all' ? counted.has(r.dealershipId) : r.dealershipId === who);
    // Once payments are live, a test-mode checkout is not business.
    const isTest = (r) => live && r.paymentProvider === 'simulated';
    const myOrders = orders.filter((r) => mine(r) && !isTest(r));
    const myBookings = bookings.filter((r) => mine(r) && !isTest(r));
    const testLeftOut = orders.filter((r) => mine(r) && isTest(r)).length
      + bookings.filter((r) => mine(r) && isTest(r)).length;
    const bins = buckets(range);

    const into = (rows, key) => {
      rows.forEach((r) => {
        const t = Date.parse(r.createdAt);
        if (Number.isNaN(t)) return;
        const bin = bins.find((b) => t >= b.start && t < b.end);
        if (bin) bin[key] = (bin[key] || 0) + 1;
      });
    };
    into(myOrders, 'orders');
    into(myBookings, 'bookings');
    // Visitors arrive already counted per hour, so they add rather than tally.
    visits.forEach((v) => {
      if (who === 'all' ? !counted.has(v.dealershipId) : v.dealershipId !== who) return;
      const t = Date.parse(v.hour);
      const bin = bins.find((b) => t >= b.start && t < b.end);
      if (bin) bin.seen = (bin.seen || 0) + Number(v.visitors || 0);
    });

    // Money, in one currency. One dealership has one; "all" reports the
    // biggest pot and says how many it left out, rather than adding up
    // naira and pounds and calling the result a number.
    const pots = {};
    const add = (rows, amountOf) => rows.forEach((r) => {
      const t = Date.parse(r.createdAt);
      if (Number.isNaN(t) || t < bins[0].start) return;
      const c = r.currency || dealerships.find((d) => d.id === r.dealershipId)?.currency || 'USD';
      pots[c] = (pots[c] || 0) + Number(amountOf(r) || 0);
    });
    add(myOrders, (o) => o.amount);
    add(myBookings, (b) => b.total);
    const [topCurrency, topValue] = Object.entries(pots).sort((a, b) => b[1] - a[1])[0] || ['USD', 0];

    return {
      bins,
      orders: bins.reduce((s, b) => s + (b.orders || 0), 0),
      bookings: bins.reduce((s, b) => s + (b.bookings || 0), 0),
      seen: bins.reduce((s, b) => s + (b.seen || 0), 0),
      topCurrency,
      topValue,
      otherPots: Math.max(0, Object.keys(pots).length - 1),
      testLeftOut,
    };
  }, [who, range, orders, bookings, dealerships, visits, live, onlyDemos]);

  const scale = niceScale(Math.max(...data.bins.map((b) => (b.orders || 0) + (b.bookings || 0))));
  const scaleSeen = niceScale(Math.max(...data.bins.map((b) => b.seen || 0)));
  // Of the people who looked, how many went on to order or book. Only said
  // once there are enough visitors for a percentage to mean something.
  const converted = data.seen >= 20 ? ((data.orders + data.bookings) / data.seen) * 100 : null;
  const nothing = data.orders + data.bookings === 0;
  const every = labelEvery(data.bins.length);
  const n = data.bins.length;
  const span = RANGES.find((r) => r.id === range).label.toLowerCase();
  // Counted back from today, so the newest bucket is always labelled and
  // the spacing never bunches up at the right-hand end.
  const xLabel = (b, i) => ((n - 1 - i) % every === 0 ? b.label : '');
  // The newest bucket is still filling up.
  const tipLabel = (b, i) => (i === n - 1 ? `${b.label}, so far` : b.label);

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Activity</div>
          <div className="sec-s">
            Orders, hires and storefront visitors as they came in. Pick a dealership to see only theirs.
            {onlyDemos
              ? ' There are only demo showrooms so far, so these are theirs.'
              : demoOnes.length > 0 && ' Demo showrooms are left out of the totals.'}
          </div>
        </div>
      </div>

      <div className="sec-bd">
        <div className="act-filters">
          <div className="select-box">
            <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Dealership">
              <option value="all">All dealerships</option>
              {realOnes.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              {demoOnes.length > 0 && (
                <optgroup label="Demo showrooms">
                  {demoOnes.map((d) => <option key={d.id} value={d.id}>{d.name} (demo)</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div className="stepper act-range" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.id} type="button" className={range === r.id ? 'on' : ''}
                onClick={() => setRange(r.id)} aria-pressed={range === r.id}>
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="act-figures">
          <Figure label="Sales orders" value={data.orders} swatch="var(--chart-1)" />
          <Figure label="Hire bookings" value={data.bookings} swatch="var(--chart-2)" />
          <Figure
            label="Worth"
            value={compactMoney(data.topValue, data.topCurrency)}
            note={[
              data.otherPots > 0 && `${data.otherPots} other currenc${data.otherPots === 1 ? 'y' : 'ies'} not counted`,
              data.testLeftOut > 0 && `${data.testLeftOut} test-mode left out`,
            ].filter(Boolean).join(' · ') || null}
          />
          <Figure
            label="Storefront visitors"
            value={data.seen.toLocaleString('en-US')}
            swatch="var(--chart-3)"
            note={converted !== null ? `${converted < 1 ? converted.toFixed(1) : Math.round(converted)}% went on to order or book` : null}
          />
        </div>

        {nothing ? (
          <p className="act-empty">Nothing {picked ? `at ${picked.name}` : 'anywhere'} in the last {span}.</p>
        ) : (
          <>
            <div className="act-legend">
              <span><i style={{ background: 'var(--chart-1)' }} />Sales orders</span>
              <span><i style={{ background: 'var(--chart-2)' }} />Hire bookings</span>
            </div>
            <Frame scale={scale} hovering={hover !== null} onLeave={() => setHover(null)}>
              {data.bins.map((b, i) => {
                const o = b.orders || 0;
                const k = b.bookings || 0;
                return (
                  <div
                    className={`act-col${hover === i ? ' on' : ''}`}
                    key={b.start}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    tabIndex={0}
                    role="img"
                    aria-label={`${b.label}: ${plural(o, 'order')}, ${plural(k, 'hire')}`}
                  >
                    <div className="act-stack">
                      {o > 0 && <div className={`act-seg sale${k > 0 ? '' : ' top'}`} style={{ height: pct(o, scale.top) }} />}
                      {k > 0 && <div className={`act-seg hire top${o > 0 ? ' over' : ''}`} style={{ height: pct(k, scale.top) }} />}
                    </div>
                    <span className="act-x">{xLabel(b, i)}</span>

                    {hover === i && (
                      <div className={`act-tip${edge(i, n)}`} role="status">
                        <strong>{tipLabel(b, i)}</strong>
                        <span><i style={{ background: 'var(--chart-1)' }} />{plural(o, 'order')}</span>
                        <span><i style={{ background: 'var(--chart-2)' }} />{plural(k, 'hire')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </Frame>
          </>
        )}

        <div className="act-sub">
          <div className="act-sub-h">Storefront visitors</div>
          <div className="act-sub-s">
            People, not page loads: each is counted once a day per storefront. The dealership's own team is left out.
          </div>
          {data.seen === 0 ? (
            <p className="act-empty">No visitors {picked ? `to ${picked.name}` : 'anywhere'} in the last {span}.</p>
          ) : (
            <Frame scale={scaleSeen} small line hovering={hoverSeen !== null} onLeave={() => setHoverSeen(null)}
              under={<VisitorLine bins={data.bins} top={scaleSeen.top} />}>
              {data.bins.map((b, i) => {
                const v = b.seen || 0;
                return (
                  <div
                    className={`act-col${hoverSeen === i ? ' on' : ''}`}
                    key={b.start}
                    onMouseEnter={() => setHoverSeen(i)}
                    onFocus={() => setHoverSeen(i)}
                    onBlur={() => setHoverSeen(null)}
                    tabIndex={0}
                    role="img"
                    aria-label={`${b.label}: ${plural(v, 'visitor')}`}
                  >
                    {hoverSeen === i && <span className="act-pt" style={{ bottom: pct(v, scaleSeen.top) }} />}
                    <span className="act-x">{xLabel(b, i)}</span>
                    {hoverSeen === i && (
                      <div className={`act-tip${edge(i, n)}`} role="status">
                        <strong>{tipLabel(b, i)}</strong>
                        <span><i style={{ background: 'var(--chart-3)' }} />{plural(v, 'visitor')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </Frame>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The plot: gridlines on round numbers with their values in a gutter on the
 * left, and a row of columns over them. Each column is the whole hit target,
 * so a thin bar on a quiet day is still easy to point at.
 */
function Frame({ scale, small, line, hovering, onLeave, under, children }) {
  return (
    <div className={`act-plot${small ? ' small' : ''}${line ? ' line' : ''}`}>
      <div className="act-grid" aria-hidden="true">
        {scale.ticks.map((t) => (
          <div key={t} className={`act-gl${t === 0 ? ' base' : ''}`} style={{ bottom: pct(t, scale.top) }}>
            <span>{compact.format(t)}</span>
          </div>
        ))}
      </div>
      <div className={`act-cols${hovering ? ' hovering' : ''}`} onMouseLeave={onLeave}>
        {under}
        {children}
      </div>
    </div>
  );
}

/**
 * Visitors as a line through the middle of each day's column, over a wash of
 * the same colour that fades to nothing at the baseline. The SVG stretches to
 * fit, and the stroke is told not to stretch with it. The last step, into
 * today, is dashed: today is not over, and a solid line diving to the
 * baseline would read as a collapse.
 */
function VisitorLine({ bins, top }) {
  const id = `act-wash-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const pts = bins.map((b, i) => `${i + 0.5} ${(100 - Math.min(100, ((b.seen || 0) / top) * 100)).toFixed(2)}`);
  const path = `M${pts.join(' L')}`;
  const done = `M${pts.slice(0, -1).join(' L')}`;
  const today = `M${pts.slice(-2).join(' L')}`;
  return (
    <svg className="act-svg" viewBox={`0 0 ${bins.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--chart-3)', stopOpacity: 0.22 }} />
          <stop offset="1" style={{ stopColor: 'var(--chart-3)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <path d={`${path} L${bins.length - 0.5} 100 L0.5 100 Z`} fill={`url(#${id})`} />
      <path d={done} className="act-line" vectorEffect="non-scaling-stroke" />
      <path d={today} className="act-line now" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Figure({ label, value, note, swatch }) {
  return (
    <div className="act-fig">
      <div className="act-fig-k">
        {swatch && <i className="act-dot" style={{ background: swatch }} />}
        {label}
      </div>
      <div className="act-fig-v mono">{value}</div>
      {note && <div className="act-fig-n">{note}</div>}
    </div>
  );
}
