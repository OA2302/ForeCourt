import { useState, useEffect, useCallback, useRef } from 'react';
import BrandMark from '../components/BrandMark';
import { brand } from '../lib/brand';
import { paymentReceipt, verifyPayment, paymentsMode } from '../backend';
import { Loading, toast } from '../components/Ui';
import { IClose, IClock, ICopy } from '../components/Icons';
import { SuccessBody } from '../components/SuccessPanel';
import { navigate, go, Link } from '../lib/router';
import { storeHref } from '../lib/site';
import { money } from '../lib/money';

const when = (iso) => (iso
  ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  : '');
const day = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const METHOD = { card: 'Card', transfer: 'Bank transfer', direct: 'Bank transfer to the dealership' };

/** What the payment was for, in words: the car, the hire's dates, or the plan. */
function forWhat(r) {
  if (r.kind === 'plan') {
    const plan = r.plan ? r.plan[0].toUpperCase() + r.plan.slice(1) : 'Your';
    return `${plan} plan, ${r.term === 'year' ? 'one year' : 'one month'}`;
  }
  const what = r.item || (r.kind === 'booking' ? 'A hire' : 'A car');
  if (r.kind === 'booking' && r.startsOn) return `${what}, ${day(r.startsOn)} to ${day(r.endsOn)}`;
  if (r.intent === 'deposit') return `${what}, deposit`;
  return what;
}

/** The rows a receipt needs, and nothing of anybody's personal details. */
function Details({ r }) {
  const cur = { currency: r.currency };
  const rows = [
    ['Amount', money(r.amount, cur)],
    ['For', forWhat(r)],
    r.dealershipName && [r.kind === 'plan' ? 'Dealership' : 'Paid to', r.dealershipName],
    r.method && ['Paid by', METHOD[r.method] || r.method],
    [r.settledAt ? 'Paid on' : 'Started', when(r.settledAt || r.createdAt)],
    r.kind !== 'plan' && r.status === 'paid' && r.totalPrice != null && r.paidSoFar != null && r.paidSoFar + 0.5 < r.totalPrice
      && ['Paid so far', `${money(r.paidSoFar, cur)} of ${money(r.totalPrice, cur)}`],
    r.refundedAt && ['Refunded on', when(r.refundedAt)],
  ].filter(Boolean);
  return (
    <dl className="receipt">
      {rows.map(([k, v]) => (
        <div key={k} className="receipt-row"><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

function Reference({ value }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); toast('Reference copied', 'success'); }
    catch { /* it is on screen to copy by hand */ }
  };
  return (
    <div className="receipt-ref">
      <span className="hint">Reference</span>
      <span className="mono">{value}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={copy} aria-label="Copy the reference">
        <ICopy width={14} height={14} /> Copy
      </button>
    </div>
  );
}

/** The headline says what just happened, and congratulates a buyer on a car. */
function headline(r) {
  if (r.kind === 'plan') return 'Your plan is paid';
  if (r.kind === 'booking') return r.intent === 'deposit' ? 'Your dates are held' : 'Your hire is confirmed';
  if (r.intent === 'deposit') return r.item ? `The ${r.item} is reserved for you` : 'Your car is reserved for you';
  const finished = r.totalPrice == null || r.paidSoFar == null || r.paidSoFar + 0.5 >= r.totalPrice;
  if (!finished) return 'Payment received';
  return r.item ? `Congratulations, the ${r.item} is yours` : 'Congratulations, your car is yours';
}

const NEXT = (r) => {
  if (r.kind === 'plan') return 'Your plan is active now. A receipt is on its way to your email.';
  if (r.intent === 'deposit') return 'The dealership has been told and will be in touch about the balance. A receipt is on its way to your email.';
  return 'The dealership has been told and will be in touch about collection. A receipt is on its way to your email.';
};

/**
 * Where a hosted checkout drops the customer back, and a receipt they can
 * come back to: the reference in the address is the key to it.
 *
 * It asks the payments function to confirm with the provider before
 * showing anything, because "?status=success" in a URL is worth nothing,
 * then reads the receipt through payment_receipt. The payments table itself
 * is only readable by the dealership, which is why buyers used to be told
 * their payment could not be found. A payment still settling is checked
 * again on its own for a minute and a half.
 */
export default function PayReturn() {
  const reference = new URLSearchParams(window.location.search).get('reference') || '';
  const [receipt, setReceipt] = useState(null);
  const [state, setState] = useState('checking');   // checking | paid | pending | failed | refunding | refunded | missing
  const [tries, setTries] = useState(0);
  const live = useRef(false);

  const check = useCallback(async () => {
    if (!reference) { setState('missing'); return; }
    try {
      const { provider } = await paymentsMode();
      live.current = provider !== 'simulated';
      if (live.current) await verifyPayment(reference).catch(() => {});
      const r = await paymentReceipt(reference);
      setReceipt(r);
      setState(!r ? 'missing' : ['paid', 'failed', 'refunding', 'refunded'].includes(r.status) ? r.status : 'pending');
    } catch {
      setState('missing');
    }
  }, [reference]);

  useEffect(() => { document.title = `Payment · ${brand()}`; check(); }, [check]);

  // A card usually lands in seconds and a bank transfer in a minute or two.
  useEffect(() => {
    if (state !== 'pending' || !live.current || tries >= 18) return undefined;
    const t = setTimeout(() => { setTries((n) => n + 1); check(); }, 5000);
    return () => clearTimeout(t);
  }, [state, tries, check]);

  const r = receipt;
  const back = r?.kind === 'plan' ? '/dashboard/billing' : '/account/orders';

  const actions = r && (
    <div className="receipt-acts">
      <button type="button" className="btn btn-primary btn-block" onClick={() => navigate(back)}>
        {r.kind === 'plan' ? 'Go to Plan & billing' : 'View your orders'}
      </button>
      {r.kind !== 'plan' && r.dealershipSlug && (
        <button type="button" className="btn btn-ghost btn-block" onClick={() => go(storeHref(r.dealershipSlug))}>
          Back to {r.dealershipName}
        </button>
      )}
      <button type="button" className="btn btn-ghost btn-block" onClick={() => window.print()}>Print or save as PDF</button>
    </div>
  );

  return (
    <div className="auth-page">
      <Link to="/" className="mk-logo" style={{ marginBottom: 26 }}>
        <BrandMark size={25} />{brand()}
      </Link>

      <div className="auth-card" style={{ textAlign: 'center' }}>
        {state === 'checking' && <Loading label="Checking with the payment provider…" />}

        {r?.testMode && state !== 'checking' && (
          <div className="receipt-test">Test payment. No real money moved.</div>
        )}

        {state === 'paid' && (
          <>
            <SuccessBody
              headline={headline(r)}
              amount={money(r.amount, { currency: r.currency })}
              message={NEXT(r)}
              note={r.successMessage ? { from: `From ${r.dealershipName || 'the dealership'}`, text: r.successMessage } : null}
            />
            <Details r={r} />
            <Reference value={r.reference} />
            {actions}
          </>
        )}

        {state === 'pending' && (
          <>
            <div className="success waiting" role="status">
              <div className="success-mark"><IClock width={30} height={30} /></div>
              <h3 className="success-h">{live.current ? 'Waiting for the payment to confirm' : 'Not paid yet'}</h3>
              <p className="success-p">
                {!live.current
                  ? 'This payment was started but not finished, so nothing has been taken.'
                  : tries < 18
                    ? 'A card usually takes a few seconds and a bank transfer a minute or two. This page checks again by itself.'
                    : 'It has not confirmed yet. You get an email the moment it does, so there is no need to pay again.'}
              </p>
            </div>
            <Details r={r} />
            <Reference value={r.reference} />
            {live.current && tries >= 18 && (
              <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 14 }} onClick={() => { setTries(0); check(); }}>
                Check again
              </button>
            )}
            {actions}
          </>
        )}

        {state === 'failed' && (
          <>
            <div className="auth-tick bad"><IClose width={24} height={24} /></div>
            <h1 className="auth-h">This payment did not go through</h1>
            <p className="auth-p">It was stopped before any money was taken. If it was for a car, you can pay from your orders.</p>
            <Details r={r} />
            <Reference value={r.reference} />
            {actions}
          </>
        )}

        {(state === 'refunding' || state === 'refunded') && (
          <>
            <div className="success waiting" role="status">
              <div className="success-mark"><IClock width={30} height={30} /></div>
              <h3 className="success-h">{state === 'refunded' ? 'Refunded' : 'Refund on its way'}</h3>
              <p className="success-p">
                {r.dealershipName || 'The dealership'} has given this payment back. It can take a few working days to reach your account.
              </p>
            </div>
            <Details r={r} />
            <Reference value={r.reference} />
            {actions}
          </>
        )}

        {state === 'missing' && (
          <>
            <div className="auth-tick bad"><IClose width={24} height={24} /></div>
            <h1 className="auth-h">We cannot find that payment</h1>
            <p className="auth-p">
              There is no payment with reference {reference || 'on this link'}. If money did leave your account, send
              the dealership this reference and they can look it up.
            </p>
            <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/')}>Back to {brand()}</button>
          </>
        )}
      </div>
    </div>
  );
}
