import { useState, useMemo } from 'react';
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
 * rather than a line squashing the bars flat.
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

export default function Activity({ dealerships, orders, bookings, visits = [] }) {
  const [who, setWho] = useState('all');
  const [range, setRange] = useState('month');
  const [hover, setHover] = useState(null);
  const [hoverSeen, setHoverSeen] = useState(null);

  const picked = dealerships.find((d) => d.id === who) || null;

  const data = useMemo(() => {
    const mine = (r) => who === 'all' || r.dealershipId === who;
    const myOrders = orders.filter(mine);
    const myBookings = bookings.filter(mine);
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
      if (who !== 'all' && v.dealershipId !== who) return;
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
    };
  }, [who, range, orders, bookings, dealerships, visits]);

  const peak = Math.max(1, ...data.bins.map((b) => (b.orders || 0) + (b.bookings || 0)));
  const peakSeen = Math.max(1, ...data.bins.map((b) => b.seen || 0));
  // Of the people who looked, how many went on to order or book. Only said
  // once there are enough visitors for a percentage to mean something.
  const converted = data.seen >= 20 ? ((data.orders + data.bookings) / data.seen) * 100 : null;
  const nothing = data.orders + data.bookings === 0;
  const every = labelEvery(data.bins.length);

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Activity</div>
          <div className="sec-s">
            Orders, hires and storefront visitors as they came in. Pick a dealership to see only theirs.
          </div>
        </div>
      </div>

      <div className="sec-bd">
        <div className="act-filters">
          <div className="select-box">
            <select className="input" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Dealership">
              <option value="all">All dealerships</option>
              {dealerships.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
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
            note={data.otherPots > 0 ? `${data.otherPots} other currenc${data.otherPots === 1 ? 'y' : 'ies'} not counted` : null}
          />
          <Figure
            label="Storefront visitors"
            value={data.seen.toLocaleString('en-US')}
            swatch="var(--chart-3)"
            note={converted !== null ? `${converted < 1 ? converted.toFixed(1) : Math.round(converted)}% went on to order or book` : null}
          />
        </div>

        {nothing ? (
          <p className="act-empty">
            Nothing {picked ? `at ${picked.name}` : 'anywhere'} in the last {RANGES.find((r) => r.id === range).label.toLowerCase()}.
          </p>
        ) : (
          <>
            <div className="act-chart" onMouseLeave={() => setHover(null)}>
              {data.bins.map((b, i) => {
                const o = b.orders || 0;
                const k = b.bookings || 0;
                const total = o + k;
                return (
                  <div
                    className={`act-col${hover === i ? ' on' : ''}`}
                    key={b.start}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    tabIndex={0}
                    role="img"
                    aria-label={`${b.label}: ${o} order${o !== 1 ? 's' : ''}, ${k} hire${k !== 1 ? 's' : ''}`}
                  >
                    <div className="act-stack">
                      {k > 0 && <div className="act-bar hire" style={{ height: `${(k / peak) * 100}%` }} />}
                      {o > 0 && <div className="act-bar sale" style={{ height: `${(o / peak) * 100}%` }} />}
                    </div>
                    <span className="act-x">{i % every === 0 || i === data.bins.length - 1 ? b.label : ''}</span>

                    {hover === i && total > 0 && (
                      <div className="act-tip" role="status">
                        <strong>{b.label}</strong>
                        {o > 0 && <span><i style={{ background: 'var(--chart-1)' }} />{o} order{o !== 1 ? 's' : ''}</span>}
                        {k > 0 && <span><i style={{ background: 'var(--chart-2)' }} />{k} hire{k !== 1 ? 's' : ''}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
              <span className="act-peak">{peak}</span>
            </div>

            <div className="act-legend">
              <span><i style={{ background: 'var(--chart-1)' }} />Sales orders</span>
              <span><i style={{ background: 'var(--chart-2)' }} />Hire bookings</span>
            </div>
          </>
        )}

        <div className="act-sub">
          <div className="act-sub-h">Storefront visitors</div>
          <div className="act-sub-s">
            People, not page loads: each is counted once a day per storefront. The dealership's own team is left out.
          </div>
          {data.seen === 0 ? (
            <p className="act-empty">No visitors {picked ? `to ${picked.name}` : 'anywhere'} in the last {RANGES.find((r) => r.id === range).label.toLowerCase()}.</p>
          ) : (
            <div className="act-chart small" onMouseLeave={() => setHoverSeen(null)}>
              {data.bins.map((b, i) => {
                const n = b.seen || 0;
                return (
                  <div
                    className={`act-col${hoverSeen === i ? ' on' : ''}`}
                    key={b.start}
                    onMouseEnter={() => setHoverSeen(i)}
                    onFocus={() => setHoverSeen(i)}
                    tabIndex={0}
                    role="img"
                    aria-label={`${b.label}: ${n} visitor${n !== 1 ? 's' : ''}`}
                  >
                    <div className="act-stack">
                      {n > 0 && <div className="act-bar seen" style={{ height: `${(n / peakSeen) * 100}%` }} />}
                    </div>
                    <span className="act-x">{i % every === 0 || i === data.bins.length - 1 ? b.label : ''}</span>
                    {hoverSeen === i && n > 0 && (
                      <div className="act-tip" role="status">
                        <strong>{b.label}</strong>
                        <span><i style={{ background: 'var(--chart-3)' }} />{n.toLocaleString('en-US')} visitor{n !== 1 ? 's' : ''}</span>
                      </div>
                    )}
                  </div>
                );
              })}
              <span className="act-peak">{peakSeen.toLocaleString('en-US')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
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
