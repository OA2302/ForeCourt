import { useState, useEffect, useCallback } from 'react';
import { brand } from '../lib/brand';
import {
  updateDealership, startPayment, listPayments, paymentsMode, notify, cancelPlan, resumePlan, PLANS,
  upgradeCredit,
} from '../backend';
import { ICheck, ICard, IShield } from '../components/Icons';
import { toast, Spinner, Empty, Confirm } from '../components/Ui';
import PaymentSheet from '../components/PaymentSheet';
import { money } from '../lib/money';
import { date } from '../lib/format';
import { downgradeConsequences, planChangePatch } from '../lib/plans';
import { planPrice, planMoney, planCurrency, yearlyMonths, yearlySaving } from '../lib/planPricing';
import { isUpgrade, daysLeft, usableCredit, UPGRADE_MIN_DAYS } from '../lib/upgrade';


const RANK = { free: 0, starter: 1, growth: 2, scale: 3 };
const rank = (id) => RANK[id] ?? 0;

/**
 * Plan changes go through the same payment path a customer uses. Free is free
 * and applies instantly; anything else opens a checkout, and the plan only
 * moves once that payment settles — which in test mode is a click, and with a
 * provider connected is a real card.
 */
export default function Billing({ dealership, vehicles, reload }) {
  const [busy, setBusy] = useState(null);
  const [payment, setPayment] = useState(null);
  const [pendingPlan, setPendingPlan] = useState(null);
  const [confirmPlan, setConfirmPlan] = useState(null); // { plan, consequences } awaiting a yes/no
  const [provider, setProvider] = useState('simulated');
  const [history, setHistory] = useState([]);
  const [term, setTerm] = useState('month');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // What the time left on this plan is worth against a bigger one. The same
  // for every plan above this one, so it is asked once, of the biggest.
  const [credit, setCredit] = useState(0);

  const current = PLANS[dealership.plan] || PLANS.free;
  const cur = { currency: planCurrency() };
  const left = daysLeft(dealership);
  const paidFor = Boolean(dealership.planReference) && left > 0;
  const freeMonth = !dealership.planReference && left > 0 && planPrice(dealership.plan) > 0;

  useEffect(() => {
    if (dealership.plan === 'scale') { setCredit(0); return undefined; }
    let live = true;
    upgradeCredit('scale').then((c) => { if (live) setCredit(c); }).catch(() => {});
    return () => { live = false; };
  }, [dealership.plan, dealership.planRenewsAt, dealership.planReference]);

  /** What moving to `id` costs today, with the time left here taken off an upgrade. */
  const priceFor = (id) => {
    const full = planPrice(id, term);
    return isUpgrade(dealership.plan, id) ? full - usableCredit(credit, full) : full;
  };

  /**
   * Said before paying, not after: what the money buys, and what becomes of
   * the time left on the plan they are on now.
   */
  const whatHappens = (plan) => {
    const unit = term === 'year' ? 'year' : 'month';
    const base = `${money(priceFor(plan.id), cur)} for a ${unit} of ${plan.name}`;
    const days = `${left} day${left === 1 ? '' : 's'}`;
    if (plan.id === dealership.plan) {
      return left > 0 ? `${base}, added on after ${date(dealership.planRenewsAt)}.` : `${base}, starting today.`;
    }
    if (!isUpgrade(dealership.plan, plan.id)) {
      return left > 0 ? `${base}. You move to ${plan.name} straight away, and your ${days} left carry over.` : `${base}, starting today.`;
    }
    if (freeMonth) {
      return `${base}. You are on ${plan.name} from now, and the ${unit} you pay for starts when your free days end on ${date(dealership.planRenewsAt)}.`;
    }
    const off = usableCredit(credit, planPrice(plan.id, term));
    if (off > 0) return `${base}, starting today. ${money(off, cur)} comes off for the time left on ${current.name}.`;
    if (paidFor) return `${base}, starting today. The ${days} left on ${current.name} end now.`;
    return `${base}, starting today.`;
  };

  const loadHistory = useCallback(async () => {
    try { setHistory(await listPayments(dealership.id)); } catch { /* history is a nicety */ }
  }, [dealership.id]);

  useEffect(() => {
    paymentsMode().then((m) => setProvider(m.provider)).catch(() => {});
    loadHistory();
  }, [loadHistory]);

  // A plan that would turn something off — a feature the current one doesn't
  // include, or fewer listings than you're using — asks first. Moving to a
  // bigger plan never loses anything, so it never needs to.
  const choose = (plan) => {
    // The plan they are on can be paid for again, which is how renewing
    // works; only Free has nothing to pay.
    if (plan.id === dealership.plan && planPrice(plan.id) === 0) return;
    // Renewing takes nothing away, so it has nothing to warn about.
    if (plan.id === dealership.plan) { applyChoice(plan); return; }
    const consequences = downgradeConsequences(dealership, vehicles, plan);
    if (consequences.length > 0) { setConfirmPlan({ plan, consequences }); return; }
    applyChoice(plan);
  };

  const applyChoice = async (plan) => {
    setConfirmPlan(null);
    setBusy(plan.id);
    try {
      if (planPrice(plan.id) === 0) {
        await updateDealership(dealership.id, planChangePatch(dealership, plan));
        await reload();
        toast(`Switched to ${plan.name}`, 'success');
      } else {
        const opened = await startPayment({
          kind: 'plan',
          dealershipId: dealership.id,
          amount: priceFor(plan.id),
          currency: planCurrency(),   // the platform bills its own plans in one currency
          email: dealership.email,
          detail: { plan: plan.id, term, dealership: dealership.name },
        });
        setPendingPlan(plan);
        setPayment(opened);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
  };

  // Cancelling hides the storefront and keeps everything behind it. Coming
  // back is free while the time already paid for is still running; past that
  // it is a payment, which is what the plan cards are for.
  const stopPlan = async () => {
    setConfirmCancel(false);
    setLeaving(true);
    try {
      await cancelPlan();
      notify({ type: 'plan_cancelled', dealershipId: dealership.id });
      await reload();
      toast('Cancelled. Your storefront is hidden, and everything is kept', 'info');
    } catch (err) { toast(err.message, 'error'); }
    setLeaving(false);
  };

  const comeBack = async () => {
    setLeaving(true);
    try {
      await resumePlan();
      await reload();
      toast('Back on. Your storefront is live again', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setLeaving(false);
  };

  const cancelled = dealership.planStatus === 'cancelled';
  // Free to switch back on only while the time already paid for is running.
  const canResume = cancelled && (!dealership.planRenewsAt || new Date(dealership.planRenewsAt) > new Date());
  const used = vehicles.length;
  const cap = current.listings;
  const pct = cap === Infinity ? 0 : Math.min(100, Math.round((used / cap) * 100));

  if (payment && pendingPlan) {
    return (
      <PaymentSheet
        payment={payment}
        provider={provider}
        title={`${pendingPlan.name} plan`}
        summary={whatHappens(pendingPlan)}
        onPaid={async () => {
          // The payment settling is what moves plan/plan_status server-side;
          // this follow-up only turns off whatever the new plan doesn't include.
          await updateDealership(dealership.id, planChangePatch(dealership, pendingPlan));
          notify({ type: 'plan_paid', dealershipId: dealership.id, reference: payment.reference });
          setPayment(null);
          setPendingPlan(null);
          await reload();
          await loadHistory();
          toast(`You are on ${pendingPlan.name}`, 'success');
        }}
        onCancel={() => { setPayment(null); setPendingPlan(null); }}
      />
    );
  }

  return (
    <>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Your plan</div>
            <div className="sec-s">
              Member since {date(dealership.createdAt)}.
              {dealership.planRenewsAt && planPrice(current.id) > 0 && ` Renews ${date(dealership.planRenewsAt)}.`}
            </div>
          </div>
          <span className="pill pill-accent">{current.name}</span>
        </div>
        <div className="sec-bd">
          <div className="spread" style={{ marginBottom: 14 }}>
            <div>
              <div className="stat-k">Listings used</div>
              <div style={{ fontSize: 20, fontWeight: 730, letterSpacing: '-0.03em', marginTop: 3 }}>
                <span className="mono">{used}</span>
                <span style={{ color: 'var(--muted)', fontWeight: 500, fontSize: 15 }}>
                  {' '}/ {cap === Infinity ? 'unlimited' : cap}
                </span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="stat-k">Billed monthly</div>
              <div style={{ fontSize: 20, fontWeight: 730, letterSpacing: '-0.03em', marginTop: 3 }} className="mono">
                {planPrice(current.id) === 0 ? 'Free' : planMoney(current.id)}
              </div>
            </div>
          </div>

          {cap !== Infinity && (
            <div style={{ height: 7, borderRadius: 99, background: 'var(--surface-3)', overflow: 'hidden' }}>
              <div style={{
                width: `${pct}%`, height: '100%', borderRadius: 99,
                background: pct >= 100 ? 'var(--red)' : pct > 80 ? 'var(--amber)' : 'var(--accent)',
                transition: 'width .4s ease',
              }} />
            </div>
          )}
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Change plan</div>
            <div className="sec-s">
              {provider === 'simulated'
                ? `${brand()} is in test mode. Checkout runs for real, the card does not.`
                : `Paid by card through ${provider}. Cancel or change whenever you like.`}
            </div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="term-row">
            <div className="stepper" role="group" aria-label="How often you pay">
              {[['month', 'Monthly'], ['year', 'Yearly']].map(([id, label]) => (
                <button key={id} type="button" className={term === id ? 'on' : ''} onClick={() => setTerm(id)}
                  aria-pressed={term === id}
                  style={{ padding: '7px 16px', fontWeight: 600, fontSize: 13, background: term === id ? 'var(--surface)' : 'transparent' }}>
                  {label}
                </button>
              ))}
            </div>
            <span className="hint">
              A year costs {yearlyMonths()} months instead of 12
              {yearlySaving(dealership.plan) > 0 && <>, which is {planMoney(dealership.plan)} back on your plan</>}.
            </span>
          </div>

          {/* What upgrading does to the time left, before anyone picks. */}
          {dealership.plan !== 'scale' && (credit > 0 || paidFor || freeMonth) && (
            <p className="hint" style={{ margin: '0 0 14px' }}>
              {credit > 0
                ? <>Upgrading now takes <strong>{money(credit, cur)}</strong> off, for the time left on {current.name}. The new plan starts the day you pay.</>
                : freeMonth
                  ? <>You are on your free first month. Upgrading keeps the free days you have left.</>
                  : <>With {left} day{left === 1 ? '' : 's'} left, an upgrade starts today and the rest of {current.name} ends. Upgrade with {UPGRADE_MIN_DAYS} or more days left and half the month comes off.</>}
            </p>
          )}

          <div className="plans">
            {Object.values(PLANS).map((p) => {
              const on = p.id === dealership.plan;
              const tooSmall = p.listings < used;
              return (
                <div key={p.id} className={`plan${on ? ' on' : ''}`}>
                  <div className="spread">
                    <span className="plan-name">{p.name}</span>
                    {on && <span className="pill pill-accent">Current</span>}
                  </div>
                  <div className="plan-price mono">
                    {planPrice(p.id) === 0 ? 'Free' : planMoney(p.id, term)}
                    {planPrice(p.id) > 0 && <span> {term === 'year' ? '/yr' : '/mo'}</span>}
                  </div>
                  <div className="plan-feats">
                    {p.features.map((f) => (
                      <span className="plan-feat" key={f}><ICheck />{f}</span>
                    ))}
                  </div>
                  <button
                    className={`btn btn-block ${on ? 'btn-ghost' : 'btn-primary'}`}
                    style={{ marginTop: 'auto' }}
                    disabled={(on && planPrice(p.id) === 0) || busy === p.id || (!on && tooSmall)}
                    onClick={() => choose(p)}
                    title={!on && tooSmall ? `You have ${used} listings, more than this plan allows` : undefined}
                  >
                    {busy === p.id ? <Spinner size={14} />
                      : on && planPrice(p.id) === 0 ? 'Current plan'
                      : on ? `Renew · ${money(priceFor(p.id), cur)}`
                      : tooSmall ? 'Too small for your inventory'
                      : planPrice(p.id) === 0 ? 'Move to Free'
                      : `${rank(p.id) < rank(dealership.plan) ? 'Move to' : 'Upgrade ·'} ${money(priceFor(p.id), cur)}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Payments</div>
            <div className="sec-s">Everything charged through {brand()}: your plan, and money customers paid you.</div>
          </div>
        </div>
        <div className="sec-bd flush">
          {history.length === 0 ? (
            <Empty icon="🧾" title="Nothing charged yet"
              message="Plan payments and customer deposits will appear here with their references." />
          ) : (
            <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
              <table className="tbl">
                <thead>
                  <tr><th>Reference</th><th>For</th><th>Amount</th><th>Status</th><th>When</th></tr>
                </thead>
                <tbody>
                  {history.map((p) => (
                    <tr key={p.id}>
                      <td className="mono" style={{ whiteSpace: 'nowrap' }}>{p.reference}</td>
                      <td>
                        {p.kind === 'plan' ? `${PLANS[p.detail?.plan]?.name || 'Plan'} subscription` : p.detail?.vehicle || p.kind}
                        {p.detail?.intent === 'deposit' && <span className="pill pill-grey" style={{ marginLeft: 6 }}>deposit</span>}
                      </td>
                      <td className="mono">{money(p.amount, { currency: p.currency })}</td>
                      <td>
                        <span className={`pill ${p.status === 'paid' ? 'pill-green' : p.status === 'pending' ? 'pill-amber' : 'pill-grey'}`}>
                          <span className="pill-dot" />{p.status}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--muted)' }}>{date(p.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="sec-bd" style={{ paddingTop: 0 }}>
          <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
            <ICard />
            <span>
              {provider === 'simulated'
                ? 'No card details are stored anywhere. Test mode never sends anything to a bank.'
                : `Card details never touch ${brand()}; they go straight to the provider.`}
            </span>
          </p>
          <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 8 }}>
            <IShield />
            <span>Every payment here is stored securely. Only your dealership and {brand()} staff can see it.</span>
          </p>
        </div>
      </div>

      {planPrice(dealership.plan) > 0 && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">{cancelled ? 'Your subscription is cancelled' : 'Cancelling'}</div>
              <div className="sec-s">
                {cancelled
                  ? 'Your storefront is hidden from customers. Everything behind it is exactly as you left it.'
                  : 'Stopping hides your storefront. It does not delete anything.'}
              </div>
            </div>
          </div>
          <div className="sec-bd">
            {cancelled ? (
              <>
                <p className="hint" style={{ marginBottom: 14 }}>
                  {!canResume
                    ? 'The time you paid for has run out, so coming back means renewing. Pick a plan above.'
                    : dealership.planRenewsAt
                      ? `You have already paid up to ${date(dealership.planRenewsAt)}, so you can switch back on now at no cost.`
                      : 'You can switch back on now at no cost.'}
                </p>
                {canResume && (
                  <button type="button" className="btn btn-primary" onClick={comeBack} disabled={leaving}>
                    {leaving ? <Spinner size={14} /> : 'Put my storefront back'}
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="hint" style={{ marginBottom: 14 }}>
                  Your cars, your orders, your photos and your settings all stay. Your dashboard keeps working.
                  Only the public storefront goes quiet, and subscribing again brings it straight back.
                  {' '}Cancelling is limited to once a month.
                </p>
                <button type="button" className="btn btn-danger" onClick={() => setConfirmCancel(true)} disabled={leaving}>
                  {leaving ? <Spinner size={14} /> : 'Cancel my subscription'}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {confirmCancel && (
        <Confirm
          title="Cancel your subscription?"
          message={
            <>
              <strong>/d/{dealership.slug} stops showing your cars.</strong> Customers will see a short notice
              instead, and nobody can place an order or a booking until you come back.
              <br /><br />
              Nothing is deleted. Your {used} listing{used !== 1 ? 's' : ''}, your orders and your settings are
              all kept, and your dashboard carries on working.
              {dealership.planRenewsAt && new Date(dealership.planRenewsAt) > new Date() && (
                <> You have already paid up to <strong>{date(dealership.planRenewsAt)}</strong>; there is no refund
                for the rest, but you can switch back on any time before then for nothing.</>
              )}
              <br /><br />
              You can only cancel once a month, so the next time would be 30 days from today.
            </>
          }
          confirmLabel="Yes, cancel it"
          onConfirm={stopPlan}
          onCancel={() => setConfirmCancel(false)}
        />
      )}

      {confirmPlan && (
        <Confirm
          title={`Move to ${confirmPlan.plan.name}?`}
          message={
            <>
              This changes what your storefront can do:
              <br />
              {confirmPlan.consequences.map((c, i) => <span key={i}>• {c}<br /></span>)}
            </>
          }
          confirmLabel={`Yes, move to ${confirmPlan.plan.name}`}
          onConfirm={() => applyChoice(confirmPlan.plan)}
          onCancel={() => setConfirmPlan(null)}
        />
      )}
    </>
  );
}
