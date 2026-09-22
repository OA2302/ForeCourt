import { useState, useEffect, useCallback } from 'react';
import { cardSrcSet } from '../lib/image';
import { brand } from '../lib/brand';
import {
  myOrders, myBookings, listSavedVehicles, listVehicles, listDealerships, getDealership,
  getCustomerProfile, saveCustomerProfile, unsaveVehicle, signOut,
  startPayment, paymentsMode, notify, cancelMine,
} from '../backend';
import { Link, navigate } from '../lib/router';
import { Loading, Empty, Spinner, Confirm, toast } from '../components/Ui';
import { IStore, ILogout, IExternal, ICar, IHeart, ITag, IKey, ICard } from '../components/Icons';
import { date, shortDate, miles } from '../lib/format';
import { money } from '../lib/money';
import useBrand, { useSiteIdentity } from '../storefront/useBrand';
import { lastDealer } from '../lib/lastDealer';
import Mark from '../components/Mark';
import CustomerAuth from './CustomerAuth';
import AccountSettings from '../components/AccountSettings';
import PaymentSheet from '../components/PaymentSheet';

const TONE = {
  pending: 'amber', confirmed: 'accent', completed: 'green',
  active: 'violet', returned: 'green', cancelled: 'grey', refunded: 'grey',
};

// A booking left "active" past its own return date needs its own word —
// not a status the dealer has to remember to set by hand, just true or not.
const overdue = (b) => b.status === 'active' && new Date(`${b.to}T00:00:00`) < new Date();

/**
 * A shopper's own corner of Forecourt: their details and saved cars on one
 * tab, everything they have ordered or booked on the other. Reached from
 * whichever dealership's storefront they came from, so nothing here should
 * read like an invitation to go shopping at a different one — that belongs
 * to the dealership whose link they were given, not to Forecourt.
 */
export default function AccountPage({ session, tab = 'profile', onSignOut }) {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [saved, setSaved] = useState([]);
  const [stores, setStores] = useState([]);
  const [profile, setProfile] = useState({ fullName: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [provider, setProvider] = useState('simulated');
  const [paying, setPaying] = useState(null);   // { kind, row } currently in the payment sheet
  const [payment, setPayment] = useState(null); // the opened payments row
  const [brandDealer, setBrandDealer] = useState(null); // whichever storefront they arrived from
  const [dropping, setDropping] = useState(null);       // { kind, row } about to be cancelled

  // Same trick the storefront itself uses — logo, colour, tab title and
  // favicon all follow whichever dealership sent the customer here, so this
  // page reads as part of that visit rather than a trip to a different site.
  useBrand(brandDealer);
  useSiteIdentity(brandDealer);
  useEffect(() => {
    const slug = lastDealer();
    if (!slug) return;
    getDealership(slug).then((d) => { if (d) setBrandDealer(d); }).catch(() => {});
  }, []);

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

  useEffect(() => { load(); }, [load]);
  useEffect(() => { paymentsMode().then((m) => setProvider(m.provider)).catch(() => {}); }, []);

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

  /**
   * What a dealer confirming an enquiry actually needed: a way for the
   * customer to pay afterward, not only at the moment the order was placed.
   * The balance is whatever is left of the total, so this covers a deposit
   * top-up as well as paying in full for the first time.
   *
   * A finance order is the exception, and getting it wrong asked people for
   * the whole price of the car: what settles here is the deposit they agreed
   * to on the finance quote. The balance is the lender's, not ours.
   */
  const balanceDue = (kind, row) => {
    const financed = kind === 'order' && row.financeWanted && Number(row.financeDeposit) > 0;
    const total = financed
      ? Number(row.financeDeposit)
      : Number(kind === 'order' ? row.amount : row.total) || 0;
    return Math.max(0, total - Number(row.amountPaid || 0));
  };

  const payNow = async (kind, row) => {
    const due = balanceDue(kind, row);
    if (due <= 0) return;
    const financed = kind === 'order' && row.financeWanted && Number(row.financeDeposit) > 0;
    try {
      const opened = await startPayment({
        kind, dealershipId: row.dealershipId, subjectId: row.id,
        amount: due, currency: row.currency, email: session.email,
        detail: {
          intent: financed ? 'deposit' : 'full',
          vehicle: row.vehicleName,
          dealership: storeFor(row.dealershipId)?.name,
        },
      });
      setPaying({ kind, row });
      setPayment(opened);
    } catch (err) { toast(err.message, 'error'); }
  };

  /** Yours to call off while it is still pending or confirmed and not under way. */
  const canCancel = (kind, row) => ['pending', 'confirmed'].includes(row.status)
    && (kind === 'order' || !row.from || row.from > new Date().toISOString().slice(0, 10));

  const doCancel = async () => {
    const { kind, row } = dropping;
    try {
      await cancelMine({ kind, subjectId: row.id });
      setDropping(null);
      await load();
      toast(kind === 'booking' ? 'Booking cancelled' : 'Order cancelled', 'success');
    } catch (err) {
      toast(err.message, 'error');
      setDropping(null);
    }
  };

  const leave = async () => {
    await signOut();
    onSignOut?.();
    navigate('/');
    toast('Signed out', 'info');
  };

  // Not signed in: this page is the sign-in. No link out to the wider
  // marketplace here either — a customer lands on this exact screen from one
  // dealership's storefront, so it should feel like part of that visit.
  if (!session) {
    return (
      <div className="auth-page">
        {brandDealer ? (
          <Link to={`/d/${brandDealer.slug}`} className="mk-logo" style={{ marginBottom: 26 }}>
            <span className="mk-logo-mark"><Mark dealership={brandDealer} /></span>
            {brandDealer.name}
          </Link>
        ) : (
          <div className="mk-logo" style={{ marginBottom: 26 }}>
            <span className="mk-logo-mark"><IStore /></span>{brand()}
          </div>
        )}
        <div className="auth-card">
          <h1 className="auth-h">{tab === 'orders' ? 'Your orders and bookings' : 'Your account'}</h1>
          <p className="auth-p">Sign in, or create an account to see everything you have ordered or booked.</p>
          <CustomerAuth onDone={() => window.location.reload()} />
        </div>
        <p className="auth-foot">
          <Link to="/terms" className="link-quiet">Terms</Link>
          <span aria-hidden="true"> · </span>
          <Link to="/privacy" className="link-quiet">Privacy</Link>
        </p>
      </div>
    );
  }

  if (loading) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}><Loading label="Opening your account…" /></div>;
  }

  const onOrders = tab === 'orders';
  const nothingToOrder = !orders.length && !bookings.length;

  return (
    <div className="dash">
      <div className="dash-main">
        <header className="dash-top">
          {brandDealer ? (
            <Link to={`/d/${brandDealer.slug}`} className="mk-logo" style={{ fontSize: 15, minWidth: 0 }}
              title={`Back to ${brandDealer.name}`}>
              <span className="mk-logo-mark" style={{ width: 25, height: 25, flexShrink: 0 }}>
                <Mark dealership={brandDealer} />
              </span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {brandDealer.name}
              </span>
            </Link>
          ) : (
            <div className="mk-logo" style={{ fontSize: 15, minWidth: 0 }}>
              <span className="mk-logo-mark" style={{ width: 25, height: 25, flexShrink: 0 }}><IStore /></span>
              <span>{brand()}</span>
            </div>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span className="dash-top-email">{session.email}</span>
            <button className="btn btn-quiet btn-sm" onClick={leave}><ILogout />Sign out</button>
          </div>
        </header>

        <div className="dash-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/account" className={`btn btn-sm ${onOrders ? 'btn-ghost' : 'btn-primary'}`}>Your account</Link>
            <Link to="/account/orders" className={`btn btn-sm ${onOrders ? 'btn-primary' : 'btn-ghost'}`}>Orders</Link>
          </div>

          {onOrders ? (
            <>
              {nothingToOrder && (
                <Empty
                  icon="🔑"
                  title="Nothing here yet"
                  message="Order or book something and it will show up here, with the dealership's contact details."
                />
              )}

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
                                <td style={{ fontWeight: 600 }}>
                                  {o.vehicleName}
                                  {o.dealerNote && (
                                    <div className="row-quote" style={{ borderLeft: '2px solid var(--accent)' }}>
                                      {d?.name || 'The dealership'} says: {o.dealerNote}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {d ? <Link to={`/d/${d.slug}`} className="link-quiet">{d.name}<IExternal /></Link> : '—'}
                                </td>
                                <td className="mono">{money(o.amount, { currency: o.currency })}</td>
                                <td>
                                  {o.paymentStatus === 'paid' ? <span className="pill pill-green"><span className="pill-dot" />paid</span>
                                    : o.paymentStatus === 'deposit_paid' ? <span className="pill pill-accent"><span className="pill-dot" />deposit</span>
                                    : o.paymentStatus === 'refunded' ? <span className="pill pill-grey">refunded</span>
                                    : <span className="pill pill-grey">enquiry</span>}
                                  {o.status === 'confirmed' && balanceDue('order', o) > 0 && (
                                    <button className="btn btn-primary btn-sm" style={{ marginLeft: 8 }}
                                      onClick={() => payNow('order', o)}>
                                      <ICard />Pay {money(balanceDue('order', o), { currency: o.currency })}
                                    </button>
                                  )}
                                </td>
                                <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(o.createdAt)}</td>
                                <td>
                                  <span className={`pill pill-${TONE[o.status] || 'grey'}`} style={{ textTransform: 'capitalize' }}>{o.status}</span>
                                  {canCancel('order', o) && (
                                    <button type="button" className="row-note link" style={{ display: 'block' }}
                                      onClick={() => setDropping({ kind: 'order', row: o })}>
                                      cancel this order
                                    </button>
                                  )}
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
                            const late = overdue(b);
                            return (
                              <tr key={b.id}>
                                <td style={{ fontWeight: 600 }}>
                                  {b.vehicleName}
                                  {b.dealerNote && (
                                    <div className="row-quote" style={{ borderLeft: '2px solid var(--accent)' }}>
                                      {d?.name || 'The dealership'} says: {b.dealerNote}
                                    </div>
                                  )}
                                </td>
                                <td>
                                  {d ? <Link to={`/d/${d.slug}`} className="link-quiet">{d.name}<IExternal /></Link> : '—'}
                                </td>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                  {shortDate(b.from)} → {shortDate(b.to)}
                                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{b.days} day{b.days !== 1 ? 's' : ''}</div>
                                </td>
                                <td className="mono">{money(b.total, { currency: b.currency })}</td>
                                <td>
                                  {late ? (
                                    <span className="pill pill-red" title={`Due back ${shortDate(b.to)}`}><span className="pill-dot" />overdue</span>
                                  ) : (
                                    <span className={`pill pill-${TONE[b.status] || 'grey'}`} style={{ textTransform: 'capitalize' }}>{b.status}</span>
                                  )}
                                  {b.status === 'confirmed' && balanceDue('booking', b) > 0 && (
                                    <button className="btn btn-primary btn-sm" style={{ marginLeft: 8 }}
                                      onClick={() => payNow('booking', b)}>
                                      <ICard />Pay {money(balanceDue('booking', b), { currency: b.currency })}
                                    </button>
                                  )}
                                  {canCancel('booking', b) && (
                                    <button type="button" className="row-note link" style={{ display: 'block' }}
                                      onClick={() => setDropping({ kind: 'booking', row: b })}>
                                      cancel this booking
                                    </button>
                                  )}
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
            </>
          ) : (
            <>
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

              <AccountSettings session={session} onDeleted={() => { onSignOut?.(); navigate('/'); }} />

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
                                ? <img src={v.images[0]} alt={v.name} loading="lazy" decoding="async" {...cardSrcSet(v.images[0])} />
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
            </>
          )}

          {/* The only thing on this page that names Forecourt at all — same
              small print a dealership's own storefront carries. */}
          <p style={{ display: 'flex', gap: 14, justifyContent: 'center', marginTop: 20 }}>
            <Link to="/terms" className="link-quiet" style={{ fontSize: 12 }}>Terms</Link>
            <Link to="/privacy" className="link-quiet" style={{ fontSize: 12 }}>Privacy</Link>
            <Link to="/" className="powered"><IStore width={13} height={13} />Powered by {brand()}</Link>
          </p>
        </div>
      </div>

      {dropping && (
        <Confirm
          title={dropping.kind === 'booking' ? 'Cancel this booking?' : 'Cancel this order?'}
          message={Number(dropping.row.amountPaid) > 0
            ? `${storeFor(dropping.row.dealershipId)?.name || 'The dealership'} will be told, and your ${money(dropping.row.amountPaid, { currency: dropping.row.currency })} goes back to you through them — cancelling here does not refund it automatically.`
            : `${storeFor(dropping.row.dealershipId)?.name || 'The dealership'} will be told. Nothing has been charged, so there is nothing to refund.`}
          confirmLabel={dropping.kind === 'booking' ? 'Cancel the booking' : 'Cancel the order'}
          onConfirm={doCancel}
          onCancel={() => setDropping(null)}
        />
      )}

      {paying && payment && (
        <PaymentSheet
          payment={payment}
          provider={provider}
          title={`Pay for the ${paying.row.vehicleName}`}
          summary={paying.kind === 'order' && paying.row.financeWanted && Number(paying.row.financeDeposit) > 0
            ? `Your finance deposit. The remaining ${money(Number(paying.row.amount) - Number(paying.row.financeDeposit), { currency: paying.row.currency })} is the finance agreement, arranged with ${storeFor(paying.row.dealershipId)?.name || 'the dealership'}.`
            : `${storeFor(paying.row.dealershipId)?.name || 'The dealership'} confirmed this — paying settles the balance.`}
          onPaid={() => {
            notify({ type: 'paid', kind: paying.kind, subjectId: paying.row.id });
            setPaying(null);
            setPayment(null);
            load();
            toast('Payment received', 'success');
          }}
          onCancel={() => { setPaying(null); setPayment(null); }}
        />
      )}
    </div>
  );
}
