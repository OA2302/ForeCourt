import { useState, useEffect, useCallback } from 'react';
import { cardSrcSet, cardUrl } from '../lib/image';
import { brand } from '../lib/brand';
import {
  myOrders, myBookings, listSavedVehicles, getVehicle, listDealerships, getDealership,
  getCustomerProfile, saveCustomerProfile, unsaveVehicle, signOut,
  startPayment, paymentsMode, cancelMine,
} from '../backend';
import { Link, navigate } from '../lib/router';
import { storeHref, mainHref } from '../lib/site';
import { Loading, Empty, Spinner, Confirm, toast } from '../components/Ui';
import { IStore, ILogout, IExternal, ICar, IHeart, ICard } from '../components/Icons';
import { date, shortDate, distance } from '../lib/format';
import { money } from '../lib/money';
import useBrand, { useSiteIdentity } from '../storefront/useBrand';
import { lastDealer } from '../lib/lastDealer';
import Mark from '../components/Mark';
import CustomerAuth from './CustomerAuth';
import AccountSettings from '../components/AccountSettings';
import PaymentSheet from '../components/PaymentSheet';
import SuccessPanel from '../components/SuccessPanel';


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

/**
 * One order or one hire, written the way a customer would describe it rather
 * than the way the database stores it. Nobody thinks of their car as a row
 * with an intent of "enquiry" and a payment_status of "unpaid"; they think
 * "I asked about it and I am still waiting to hear back".
 */
function story(kind, row, dealerName, late) {
  const who = dealerName || 'the dealership';
  if (row.status === 'cancelled') return 'Cancelled.';
  if (row.paymentStatus === 'refunded') return `Refunded by ${who}.`;
  if (row.transferSentAt && row.paymentStatus !== 'paid') {
    return `You sent a bank transfer on ${shortDate(row.transferSentAt)}. Waiting for ${who} to see it arrive.`;
  }

  if (kind === 'booking') {
    if (late) return `This was due back on ${shortDate(row.to)}. Give ${who} a ring.`;
    if (row.status === 'returned') return 'Returned, and that is that.';
    if (row.status === 'active') return `Out with you now, back on ${shortDate(row.to)}.`;
    if (row.status === 'pending') return `Waiting for ${who} to confirm these dates.`;
    if (row.paymentStatus === 'paid') return `Paid in full. Collect it on ${shortDate(row.from)}.`;
    if (row.paymentStatus === 'deposit_paid') return `Deposit paid. The rest is settled with ${who} when you collect.`;
    return `Confirmed for ${shortDate(row.from)}. ${who} will be in touch.`;
  }

  if (row.status === 'completed') return 'All done.';
  if (row.status === 'pending') {
    return row.intent === 'test_drive'
      ? `Waiting for ${who} to confirm your test drive.`
      : `Waiting for ${who} to come back to you.`;
  }
  if (row.paymentStatus === 'paid') return 'Paid in full.';
  if (row.paymentStatus === 'deposit_paid') return `Deposit paid, so it is being held for you. The balance is arranged with ${who}.`;
  return `${who} has confirmed this and will be in touch.`;
}

/** The short label on the pill, which is the status a person would use. */
function badge(kind, row, late) {
  if (late) return { tone: 'red', text: 'Overdue' };
  if (row.status === 'cancelled') return { tone: 'grey', text: 'Cancelled' };
  if (row.status === 'completed' || row.status === 'returned') return { tone: 'grey', text: 'Finished' };
  if (row.status === 'active') return { tone: 'green', text: 'With you' };
  if (row.transferSentAt && row.paymentStatus !== 'paid') return { tone: 'amber', text: 'Transfer sent' };
  if (row.status === 'pending') return { tone: 'amber', text: 'Waiting' };
  if (row.paymentStatus === 'paid') return { tone: 'green', text: 'Paid' };
  return { tone: 'accent', text: 'Confirmed' };
}

function Deal({ kind, row, dealer, shot, late, owed, canPay, canCancel, onPay, onCancel }) {
  const rent = kind === 'booking';
  const pill = badge(kind, row, late);
  const cur = { currency: row.currency };

  return (
    <article className="deal">
      <div className="deal-shot">
        {shot ? <img src={shot} alt="" loading="lazy" decoding="async" /> : <ICar />}
      </div>

      <div className="deal-body">
        <div className="deal-top">
          <h3 className="deal-name">{row.vehicleName}</h3>
          <span className={`pill pill-${pill.tone}`}><span className="pill-dot" />{pill.text}</span>
        </div>

        <p className="deal-story">{story(kind, row, dealer?.name, late)}</p>

        <div className="deal-facts">
          {dealer && <Link to={storeHref(dealer.slug)} className="link-quiet">{dealer.name}<IExternal /></Link>}
          {rent
            ? <span>{shortDate(row.from)} to {shortDate(row.to)}, {row.days} day{row.days !== 1 ? 's' : ''}</span>
            : <span>Asked {date(row.createdAt)}</span>}
          {/* An enquiry owes nothing, so showing the sticker price beside it
              only makes people think they have been billed for a car. */}
          {(rent || row.paymentStatus !== 'unpaid') && (
            <span className="mono">
              {money(rent ? row.total : row.amount, cur)}
              {row.amountPaid > 0 && row.amountPaid < (rent ? row.total : row.amount)
                && <> · {money(row.amountPaid, cur)} paid</>}
            </span>
          )}
        </div>

        {row.dealerNote && (
          <p className="deal-note">
            <strong>{dealer?.name || 'The dealership'}:</strong> {row.dealerNote}
          </p>
        )}

        {(canPay || canCancel) && (
          <div className="deal-acts">
            {canPay && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onPay}>
                <ICard />Pay {money(owed, cur)}
              </button>
            )}
            {canCancel && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
                Cancel this {rent ? 'booking' : 'order'}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function AccountPage({ session, tab = 'profile', onSignOut }) {
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [saved, setSaved] = useState([]);
  const [cars, setCars] = useState(() => new Map());   // vehicle id → the row, for photos
  const [stores, setStores] = useState([]);
  const [profile, setProfile] = useState({ fullName: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);
  const [provider, setProvider] = useState('simulated');
  const [paying, setPaying] = useState(null);   // { kind, row } currently in the payment sheet
  const [payment, setPayment] = useState(null); // the opened payments row
  const [brandDealer, setBrandDealer] = useState(null); // whichever storefront they arrived from
  const [dropping, setDropping] = useState(null);       // { kind, row } about to be cancelled
  const [done, setDone] = useState(null);               // what just got paid or sent, for the success screen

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

    // Only the vehicles this customer actually has something to do with.
    // This used to call listVehicles() with no filter, which fetches every car
    // on the platform to show a handful of saved ones — fine at ninety cars,
    // not at nine thousand.
    const wanted = [...new Set([
      ...savedIds,
      ...o.map((x) => x.vehicleId),
      ...b.map((x) => x.vehicleId),
    ].filter(Boolean))];
    const rows = (await Promise.all(wanted.map((id) => getVehicle(id).catch(() => null)))).filter(Boolean);
    const byId = new Map(rows.map((v) => [v.id, v]));
    setCars(byId);
    setSaved(savedIds.map((id) => byId.get(id)).filter(Boolean));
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
          <Link to={storeHref(brandDealer.slug)} className="mk-logo" style={{ marginBottom: 26 }}>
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

  // Orders and hires are the same thing to a customer -- a car they are in
  // the middle of getting -- so they share one list, newest first, split by
  // whether anything is still expected to happen.
  const shotOf = (vehicleId) => {
    const full = cars.get(vehicleId)?.images?.[0];
    return full ? (cardUrl(full) || full) : null;
  };

  const DONE = ['completed', 'cancelled', 'returned'];
  const deals = [
    ...orders.map((row) => ({ kind: 'order', row })),
    ...bookings.map((row) => ({ kind: 'booking', row })),
  ].sort((a, b) => new Date(b.row.createdAt) - new Date(a.row.createdAt));
  const live = deals.filter(({ row }) => !DONE.includes(row.status));
  const past = deals.filter(({ row }) => DONE.includes(row.status));

  return (
    <div className="dash">
      <div className="dash-main">
        <header className="dash-top">
          {brandDealer ? (
            <Link to={storeHref(brandDealer.slug)} className="mk-logo" style={{ fontSize: 15, minWidth: 0 }}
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

        <div className="dash-body acct">
          <nav className="acct-tabs">
            <Link to="/account" className={`acct-tab${onOrders ? '' : ' on'}`}>Your account</Link>
            <Link to="/account/orders" className={`acct-tab${onOrders ? ' on' : ''}`}>Orders and hires</Link>
          </nav>

          {onOrders ? (
            <>
              {nothingToOrder && (
                <Empty
                  icon="🔑"
                  title="Nothing here yet"
                  message="Order or book something and it will show up here, with the dealership's contact details."
                />
              )}

              {[['Happening now', live], ['Finished', past]].map(([heading, rows]) => (
                rows.length > 0 && (
                  <section className="deals" key={heading}>
                    <h2 className="deals-h">{heading}</h2>
                    {rows.map(({ kind, row }) => {
                      const d = storeFor(row.dealershipId);
                      const late = kind === 'booking' && overdue(row);
                      const owed = balanceDue(kind, row);
                      return (
                        <Deal
                          key={`${kind}-${row.id}`}
                          kind={kind}
                          row={row}
                          dealer={d}
                          shot={shotOf(row.vehicleId)}
                          late={late}
                          owed={owed}
                          // Not while a transfer they sent is still being looked for, or a
                          // second payment on top of it is one tap away.
                          canPay={row.status === 'confirmed' && owed > 0
                            && (!row.transferSentAt || Date.now() - Date.parse(row.transferSentAt) > 3 * 86_400_000)}
                          canCancel={canCancel(kind, row)}
                          onPay={() => payNow(kind, row)}
                          onCancel={() => setDropping({ kind, row })}
                        />
                      );
                    })}
                  </section>
                )
              ))}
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
                                {v.year} · {distance(v.mileage, d)}
                              </div>
                              <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
                                {v.forSale && v.price ? money(v.price, { currency: d?.currency })
                                  : v.dailyRate ? `${money(v.dailyRate, { currency: d?.currency })}/day` : ''}
                              </div>
                              <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 10 }}>
                                {d && <Link to={storeHref(d.slug)} className="btn btn-ghost btn-sm grow">View</Link>}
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
            <Link to={mainHref('/')} className="powered"><IStore width={13} height={13} />Powered by {brand()}</Link>
          </p>
        </div>
      </div>

      {dropping && (
        <Confirm
          title={dropping.kind === 'booking' ? 'Cancel this booking?' : 'Cancel this order?'}
          message={Number(dropping.row.amountPaid) > 0
            ? `${storeFor(dropping.row.dealershipId)?.name || 'The dealership'} will be told, and your ${money(dropping.row.amountPaid, { currency: dropping.row.currency })} goes back to you through them. Cancelling here does not refund it automatically.`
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
            : `${storeFor(paying.row.dealershipId)?.name || 'The dealership'} confirmed this. Paying settles the balance.`}
          direct={{ kind: paying.kind, subjectId: paying.row.id, dealerName: storeFor(paying.row.dealershipId)?.name || 'the dealership' }}
          onPaid={(settled) => {
            // The receipt is the payment screen's to ask for, once per payment.
            setDone({ tone: 'paid', row: paying.row, kind: paying.kind, amount: settled.amount, currency: settled.currency, reference: settled.reference });
            setPaying(null);
            setPayment(null);
            load();
          }}
          onTransferSent={(info) => {
            setDone({ tone: 'waiting', row: paying.row, kind: paying.kind, amount: info.amount, currency: info.currency });
            setPaying(null);
            setPayment(null);
            load();
          }}
          onCancel={() => { setPaying(null); setPayment(null); }}
        />
      )}

      {done && (() => {
        const dealer = storeFor(done.row.dealershipId)?.name || 'the dealership';
        const waiting = done.tone === 'waiting';
        return (
          <SuccessPanel
            tone={done.tone}
            title={waiting ? 'Transfer sent' : 'Payment received'}
            headline={waiting ? 'Your transfer is on its way' : `Paid for the ${done.row.vehicleName}`}
            amount={money(done.amount, { currency: done.currency })}
            amountNote={waiting ? `sent to ${dealer} by bank transfer` : `paid to ${dealer}`}
            message={waiting
              ? `${dealer} records it the moment it reaches their account, and you get an email. Until then this order shows the transfer as sent.`
              : `A receipt is on its way to ${session?.email || 'your email'}.`}
            reference={waiting ? done.row.id.toUpperCase().slice(-8) : done.reference}
            onClose={() => setDone(null)}
          />
        );
      })()}
    </div>
  );
}
