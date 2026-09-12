import { useState, useEffect, useCallback } from 'react';
import {
  listDealerships, listVehicles, listOrders, listBookings,
  updateDealership, deleteDealership, signOut, PLANS,
} from '../backend';
import { Link, navigate } from '../lib/router';
import { Loading, Empty, Confirm, toast } from '../components/Ui';
import { IStore, ICar, ICard, IChart, ILogout, IExternal, ITrash, ISearch } from '../components/Icons';
import { money, compactMoney, date, tint } from '../lib/format';
import { isOut } from '../components/Availability';

const Stat = ({ label, value, note, icon }) => (
  <div className="stat-card">
    <div className="stat-top"><span className="stat-k">{label}</span><span className="stat-ic">{icon}</span></div>
    <div className="stat-v mono">{value}</div>
    {note && <div className="stat-note">{note}</div>}
  </div>
);

/** Forecourt's own console: every tenant, their plan, and what they are worth. */
export default function Platform({ onSignOut }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const [dealers, vehicles, orders, bookings] = await Promise.all([
      listDealerships(), listVehicles(), listOrders(), listBookings(),
    ]);
    setRows(dealers.map((d) => {
      const mine = vehicles.filter((v) => v.dealershipId === d.id);
      const sales = orders.filter((o) => o.dealershipId === d.id);
      const rents = bookings.filter((b) => b.dealershipId === d.id);
      return {
        ...d,
        listings: mine.length,
        live: mine.filter((v) => !isOut(v)).length,
        gmv: sales.reduce((s, o) => s + Number(o.amount || 0), 0)
           + rents.reduce((s, b) => s + Number(b.total || 0), 0),
        deals: sales.length + rents.length,
      };
    }));
    setLoading(false);
  }, []);

  useEffect(() => { load(); document.title = 'Platform console · Forecourt'; }, [load]);

  const toggleStatus = async (d) => {
    setBusy(d.id);
    const status = d.status === 'active' ? 'suspended' : 'active';
    try {
      await updateDealership(d.id, { status });
      await load();
      toast(status === 'active' ? `${d.name} reactivated` : `${d.name} suspended`, 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const changePlan = async (d, plan) => {
    setBusy(d.id);
    try { await updateDealership(d.id, { plan }); await load(); toast(`${d.name} → ${PLANS[plan].name}`, 'success'); }
    catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const remove = async (d) => {
    await deleteDealership(d.id);
    toast(`${d.name} removed from the platform`, 'info');
    setConfirm(null);
    load();
  };

  const leave = async () => { await signOut(); onSignOut(); navigate('/'); };

  if (loading) return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Loading the platform…" /></div>;

  const active = rows.filter((d) => d.status === 'active');
  const mrr = active.reduce((s, d) => s + (PLANS[d.plan]?.price || 0), 0);
  const gmv = rows.reduce((s, d) => s + d.gmv, 0);
  const shown = rows.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()) || d.slug.includes(q.toLowerCase()));

  return (
    <div className="dash">
      <div className="dash-main">
        <header className="dash-top">
          <Link to="/" className="mk-logo" style={{ fontSize: 15 }}>
            <span className="mk-logo-mark" style={{ width: 25, height: 25 }}><IStore /></span>Forecourt
          </Link>
          <span className="pill pill-violet">Staff console</span>
          <button className="btn btn-quiet btn-sm" style={{ marginLeft: 'auto' }} onClick={leave}>
            <ILogout />Sign out
          </button>
        </header>

        <div className="dash-body">
          <div className="stats">
            <Stat label="Dealerships" value={rows.length} icon={<IStore />}
              note={`${active.length} active · ${rows.length - active.length} suspended`} />
            <Stat label="Monthly recurring" value={money(mrr)} icon={<ICard />} note="From active subscriptions" />
            <Stat label="Vehicles listed" value={rows.reduce((s, d) => s + d.listings, 0)} icon={<ICar />}
              note={`${rows.reduce((s, d) => s + d.live, 0)} available now`} />
            <Stat label="Volume transacted" value={compactMoney(gmv)} icon={<IChart />}
              note={`${rows.reduce((s, d) => s + d.deals, 0)} orders and bookings`} />
          </div>

          <div className="sec">
            <div className="sec-hd">
              <div>
                <div className="sec-h">Tenants</div>
                <div className="sec-s">Every dealership on the platform.</div>
              </div>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <ISearch />
                <input className="input" placeholder="Search dealerships…" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
            </div>

            {shown.length === 0 ? (
              <Empty icon="🏢" title="No dealerships" message="Nothing matches that search." />
            ) : (
              <div className="sec-bd flush">
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Dealership</th><th>Model</th><th>Listings</th>
                        <th>Volume</th><th>Plan</th><th>Joined</th><th>Status</th><th />
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <span className="store-card-mark" style={{ width: 32, height: 32, fontSize: 15, background: tint(d.accent, 0.12), color: d.accent }}>
                                {d.logo}
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 650 }}>{d.name}</div>
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>/d/{d.slug}</div>
                              </div>
                            </div>
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {d.modes.sale && d.modes.rent ? 'Sales & rentals' : d.modes.rent ? 'Rentals' : 'Sales'}
                          </td>
                          <td className="mono">{d.live} / {d.listings}</td>
                          <td className="mono" style={{ fontWeight: 650 }}>{compactMoney(d.gmv)}</td>
                          <td>
                            <select
                              className="input" style={{ padding: '6px 26px 6px 9px', fontSize: 12.5, minWidth: 108 }}
                              value={d.plan} disabled={busy === d.id}
                              onChange={(e) => changePlan(d, e.target.value)}
                              aria-label={`Plan for ${d.name}`}
                            >
                              {Object.values(PLANS).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                          </td>
                          <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(d.createdAt)}</td>
                          <td>
                            <button
                              className={`pill ${d.status === 'active' ? 'pill-green' : 'pill-grey'}`}
                              onClick={() => toggleStatus(d)} disabled={busy === d.id}
                              title={d.status === 'active' ? 'Suspend this dealership' : 'Reactivate'}
                            >
                              <span className="pill-dot" />{d.status}
                            </button>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6 }}>
                              <Link to={`/d/${d.slug}`} className="mini" title="Open storefront"><IExternal /></Link>
                              <button className="mini danger" onClick={() => setConfirm(d)} title="Remove tenant"><ITrash /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {confirm && (
        <Confirm
          title={`Remove ${confirm.name}?`}
          message="Their storefront, inventory, orders and bookings all go with them. This cannot be undone."
          confirmLabel="Remove tenant"
          onConfirm={() => remove(confirm)}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
