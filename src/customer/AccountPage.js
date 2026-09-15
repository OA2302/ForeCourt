import { useState, useEffect, useCallback } from 'react';
import {
  myOrders, myBookings, listSavedVehicles, listVehicles, listDealerships,
  getCustomerProfile, saveCustomerProfile, unsaveVehicle, signOut,
} from '../backend';
import { Link, navigate } from '../lib/router';
import { Loading, Empty, Spinner, toast } from '../components/Ui';
import { IStore, ILogout, IExternal, ICar, IHeart, ITag, IKey } from '../components/Icons';
import Mark from '../components/Mark';
import { date, shortDate, miles } from '../lib/format';
import { money } from '../lib/money';
import CustomerAuth from './CustomerAuth';
import AccountSettings from '../components/AccountSettings';

const TONE = {
  pending: 'amber', confirmed: 'accent', completed: 'green',
  active: 'violet', returned: 'green', cancelled: 'grey',
};

/**
 * A shopper's own corner of Forecourt: what they have ordered or booked across
 * every dealership, and the cars they saved. Dealerships see their own orders
 * here too, but never each other's, and never this page.
 */
export default function AccountPage({ session, onSignOut, onOpenStorefront }) {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [saved, setSaved] = useState([]);
  const [stores, setStores] = useState([]);
  const [profile, setProfile] = useState({ fullName: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);

  const load = useCallback(async () => {
    if (!session) { setLoading(false); return; }
    const [o, b, savedIds, dealers, p] = await Promise.all([
      myOrders(), myBookings(), listSavedVehicles(), listDealerships(), getCustomerProfile(),
    ]);
    setOrders(o);
    setBookings(b);
    setStores(dealers);
    if (p) setProfile({ fullName: p.fullName || '', phone: p.phone || '' });

    if (savedIds.length) {
      const all = await listVehicles();
      setSaved(all.filter((v) => savedIds.includes(v.id)));
    } else {
      setSaved([]);
    }
    setLoading(false);
  }, [session]);

  useEffect(() => { document.title = 'Your account · Forecourt'; }, []);
  useEffect(() => { load(); }, [load]);

  const storeFor = (id) => stores.find((d) => d.id === id);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await saveCustomerProfile(profile);
      window.dispatchEvent(new Event('forecourt:session'));
      toast('Saved', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setSavingProfile(false);
  };

  const drop = async (v) => {
    try {
      await unsaveVehicle(v.id);
      setSaved((list) => list.filter((x) => x.id !== v.id));
    } catch (err) { toast(err.message, 'error'); }
  };

  const leave = async () => {
    await signOut();
    onSignOut?.();
    navigate('/');
    toast('Signed out', 'info');
  };

  // Not signed in: this page is the sign-in.
  if (!session) {
    return (
      <div className="auth-page">
        <Link to="/" className="mk-logo" style={{ marginBottom: 26 }}>
          <span className="mk-logo-mark"><IStore /></span>Forecourt
        </Link>
        <div className="auth-card">
          <h1 className="auth-h">Your orders and saved cars</h1>
          <p className="auth-p">Sign in, or create an account to see everything you have ordered or booked.</p>
          <CustomerAuth onDone={() => window.location.reload()} />
        </div>
        <p className="auth-foot"><Link to="/">Back to Forecourt</Link></p>
      </div>
    );
  }

  if (loading) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Opening your account…" /></div>;
  }

  const nothing = !orders.length && !bookings.length && !saved.length;

  return (
    <div className="dash">
      <div className="dash-main">
        <header className="dash-top">
          <Link to="/" className="mk-logo" style={{ fontSize: 15 }}>
            <span className="mk-logo-mark" style={{ width: 25, height: 25 }}><IStore /></span>Forecourt
          </Link>
          <span className="pill pill-grey">Your account</span>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>{session.email}</span>
            <button className="btn btn-quiet btn-sm" onClick={leave}><ILogout />Sign out</button>
          </div>
        </header>

        <div className="dash-body">
          {nothing && (
            <Empty
              icon="🔑"
              title="Nothing here yet"
              message="Order or book from any Forecourt storefront and it will show up here, with the dealership's contact details."
              action={<Link to="/" className="btn btn-primary">Browse dealerships</Link>}
            />
          )}

          {/* ── Details ─────────────────────────────────────── */}
          <form className="sec" onSubmit={saveProfile}>
            <div className="sec-hd">
              <div>
                <div className="sec-h">Your details</div>
                <div className="sec-s">Filled in for you next time you order, so you type them once.</div>
              </div>
            </div>
            <div className="sec-bd">
              <div className="fgrid">
                <div className="field">
                  <label className="label">Name</label>
                  <input className="input" value={profile.fullName} disabled={savingProfile}
                    onChange={(e) => setProfile((p) => ({ ...p, fullName: e.target.value }))}
                    placeholder="Alex Moreau" />
                </div>
                <div className="field">
                  <label className="label">Phone</label>
                  <input className="input" value={profile.phone} disabled={savingProfile}
                    onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+234 801 234 5678" />
                  <span className="hint">Dealerships ring this number about your order.</span>
                </div>
              </div>
              <div className="form-acts">
                <button className="btn btn-primary" type="submit" disabled={savingProfile}>
                  {savingProfile ? <><Spinner size={14} />Saving…</> : 'Save details'}
                </button>
              </div>
            </div>
          </form>

          <AccountSettings session={session} />

          {/* ── Orders ──────────────────────────────────────── */}
          {orders.length > 0 && (
            <div className="sec">
              <div className="sec-hd">
                <div>
                  <div className="sec-h"><ITag />Orders</div>
                  <div className="sec-s">{orders.length} order{orders.length !== 1 ? 's' : ''}.</div>
                </div>
              </div>
              <div className="sec-bd flush">
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl">
                    <thead>
                      <tr><th>Vehicle</th><th>Dealership</th><th>Amount</th><th>Paid</th><th>Placed</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => {
                        const d = storeFor(o.dealershipId);
                        return (
                          <tr key={o.id}>
                            <td style={{ fontWeight: 600 }}>{o.vehicleName}</td>
                            <td>
                              {d ? <Link to={`/d/${d.slug}`} className="link-quiet">{d.name}<IExternal /></Link> : '—'}
                            </td>
                            <td className="mono">{money(o.amount, { currency: o.currency })}</td>
                            <td>
                              {o.paymentStatus === 'paid' ? <span className="pill pill-green"><span className="pill-dot" />paid</span>
                                : o.paymentStatus === 'deposit_paid' ? <span className="pill pill-accent"><span className="pill-dot" />deposit</span>
                                : <span className="pill pill-grey">enquiry</span>}
                            </td>
                            <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(o.createdAt)}</td>
                            <td>
                              <span className={`pill pill-${TONE[o.status] || 'grey'}`} style={{ textTransform: 'capitalize' }}>{o.status}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── Bookings ────────────────────────────────────── */}
          {bookings.length > 0 && (
            <div className="sec">
              <div className="sec-hd">
                <div>
                  <div className="sec-h"><IKey />Rentals</div>
                  <div className="sec-s">{bookings.length} booking{bookings.length !== 1 ? 's' : ''}.</div>
                </div>
              </div>
              <div className="sec-bd flush">
                <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
                  <table className="tbl">
                    <thead>
                      <tr><th>Vehicle</th><th>Dealership</th><th>Dates</th><th>Total</th><th>Status</th></tr>
                    </thead>
                    <tbody>
                      {bookings.map((b) => {
                        const d = storeFor(b.dealershipId);
                        return (
                          <tr key={b.id}>
                            <td style={{ fontWeight: 600 }}>{b.vehicleName}</td>
                            <td>
                              {d ? <Link to={`/d/${d.slug}`} className="link-quiet">{d.name}<IExternal /></Link> : '—'}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {shortDate(b.from)} → {shortDate(b.to)}
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{b.days} day{b.days !== 1 ? 's' : ''}</div>
                            </td>
                            <td className="mono">{money(b.total, { currency: b.currency })}</td>
                            <td>
                              <span className={`pill pill-${TONE[b.status] || 'grey'}`} style={{ textTransform: 'capitalize' }}>{b.status}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── Saved ───────────────────────────────────────── */}
          {saved.length > 0 && (
            <div className="sec">
              <div className="sec-hd">
                <div>
                  <div className="sec-h"><IHeart />Saved vehicles</div>
                  <div className="sec-s">Kept against your account, so they follow you between devices.</div>
                </div>
              </div>
              <div className="sec-bd">
                <div className="saved-grid">
                  {saved.map((v) => {
                    const d = storeFor(v.dealershipId);
                    return (
                      <div className="saved-card" key={v.id}>
                        <div className="saved-shot">
                          {v.images?.[0]
                            ? <img src={v.images[0]} alt={v.name} loading="lazy" />
                            : <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><ICar /></div>}
                        </div>
                        <div className="saved-bd">
                          <div style={{ fontWeight: 650, fontSize: 13.5 }}>{v.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {v.year} · {miles(v.mileage)}
                          </div>
                          <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
                            {v.forSale && v.price ? money(v.price, { currency: d?.currency })
                              : v.dailyRate ? `${money(v.dailyRate, { currency: d?.currency })}/day` : ''}
                          </div>
                          <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 10 }}>
                            {d && <Link to={`/d/${d.slug}`} className="btn btn-ghost btn-sm grow">View</Link>}
                            <button className="mini danger" title="Remove" onClick={() => drop(v)}><IHeart filled /></button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ── The other door ──────────────────────────────── */}
          <div className="sec">
            <div className="sec-bd">
              <div className="notice quiet">
                <Mark logo="🏁" className="store-card-mark" style={{ width: 34, height: 34, background: 'var(--surface-3)' }} />
                <span>
                  <strong>Sell or rent vehicles yourself?</strong><br />
                  You can open a dealership storefront on this same account.
                </span>
                <button className="btn btn-sm btn-primary" onClick={onOpenStorefront}>Open a storefront</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
