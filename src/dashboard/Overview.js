import { ICar, ITag, IKey, IChart, IExternal, IPlus } from '../components/Icons';
import { date, shortDate } from '../lib/format';
import { moneyIn, compactMoney } from '../lib/money';
import { isOut } from '../components/Availability';
import { Link } from '../lib/router';
import { Empty } from '../components/Ui';
import { PLANS } from '../backend';
import { overflowCount } from '../lib/plans';

const Stat = ({ label, value, note, icon }) => (
  <div className="stat-card">
    <div className="stat-top">
      <span className="stat-k">{label}</span>
      <span className="stat-ic">{icon}</span>
    </div>
    <div className="stat-v mono">{value}</div>
    {note && <div className="stat-note">{note}</div>}
  </div>
);

export default function Overview({ dealership, vehicles, orders, bookings, onGo }) {
  const money = moneyIn(dealership.currency);
  const live = vehicles.filter((v) => !isOut(v));
  const plan = PLANS[dealership.plan] || PLANS.starter;

  const salesRevenue = orders
    .filter((o) => ['confirmed', 'completed'].includes(o.status))
    .reduce((s, o) => s + Number(o.amount || 0), 0);
  const rentRevenue = bookings
    .filter((b) => ['confirmed', 'active', 'returned'].includes(b.status))
    .reduce((s, b) => s + Number(b.total || 0), 0);

  const openOrders = orders.filter((o) => o.status === 'pending').length;
  const openBookings = bookings.filter((b) => b.status === 'pending').length;

  // One merged activity feed, newest first.
  const activity = [
    ...orders.map((o) => ({ ...o, kind: 'order' })),
    ...bookings.map((b) => ({ ...b, kind: 'booking' })),
  ].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 6);

  const atLimit = vehicles.length >= plan.listings;
  const overflow = overflowCount(vehicles, dealership);

  return (
    <>
      <div className="stats">
        <Stat label="Listings live" value={live.length} icon={<ICar />}
          note={`${vehicles.length} total${plan.listings !== Infinity ? ` of ${plan.listings} allowed` : ''}`} />
        {dealership.modes.sale && (
          <Stat label="Sales booked" value={compactMoney(salesRevenue, dealership.currency)} icon={<ITag />}
            note={`${orders.length} order${orders.length !== 1 ? 's' : ''} all time`} />
        )}
        {dealership.modes.rent && (
          <Stat label="Rental income" value={compactMoney(rentRevenue, dealership.currency)} icon={<IKey />}
            note={`${bookings.length} booking${bookings.length !== 1 ? 's' : ''} all time`} />
        )}
        <Stat label="Needs attention" value={openOrders + openBookings} icon={<IChart />}
          note={openOrders + openBookings === 0 ? 'All caught up' : 'Pending confirmation'} />
      </div>

      {overflow > 0 ? (
        <div className="sec" style={{ borderColor: 'var(--red-line)', background: 'var(--red-soft)' }}>
          <div className="sec-bd spread">
            <div>
              <div className="sec-h">{overflow} listing{overflow !== 1 ? 's' : ''} hidden from your storefront</div>
              <div className="sec-s">
                {plan.name} allows {plan.listings}; you have {vehicles.length}. The newest, non-featured ones stopped
                showing to customers — remove some in Inventory, or upgrade to bring them all back.
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => onGo('billing')}>See plans</button>
          </div>
        </div>
      ) : atLimit && (
        <div className="sec" style={{ borderColor: 'var(--amber-line)', background: 'var(--amber-soft)' }}>
          <div className="sec-bd spread">
            <div>
              <div className="sec-h">You have hit your {plan.name} listing limit</div>
              <div className="sec-s">Upgrade to add more vehicles to your storefront.</div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => onGo('billing')}>See plans</button>
          </div>
        </div>
      )}

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Recent activity</div>
            <div className="sec-s">Orders and bookings from your storefront.</div>
          </div>
          <Link to={`/d/${dealership.slug}`} className="btn btn-ghost btn-sm"><IExternal />View storefront</Link>
        </div>

        {activity.length === 0 ? (
          <Empty
            icon="🌱"
            title="Nothing has come in yet"
            message="Share your storefront link and the first orders will show up here."
            action={<button className="btn btn-primary" onClick={() => onGo('inventory')}><IPlus />Add a vehicle</button>}
          />
        ) : (
          <div className="sec-bd flush">
            <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="tbl">
                <thead>
                  <tr><th>Type</th><th>Customer</th><th>Vehicle</th><th>Value</th><th>When</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {activity.map((a) => (
                    <tr key={a.kind + a.id}>
                      <td>
                        <span className={`pill ${a.kind === 'order' ? 'pill-accent' : 'pill-violet'}`}>
                          {a.kind === 'order' ? 'Sale' : 'Rental'}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600 }}>{a.customerName}</td>
                      <td>{a.vehicleName}</td>
                      <td className="mono" style={{ fontWeight: 650 }}>{money(a.kind === 'order' ? a.amount : a.total)}</td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>
                        {a.kind === 'booking' ? `${shortDate(a.from)} → ${shortDate(a.to)}` : date(a.createdAt)}
                      </td>
                      <td><span className="pill pill-grey" style={{ textTransform: 'capitalize' }}>{a.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
