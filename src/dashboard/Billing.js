import { useState, useEffect, useCallback } from 'react';
import { brand } from '../lib/brand';
import {
  startPayment, listPayments, paymentsMode, notify, cancelPlan, resumePlan, PLANS,
  upgradeCredit, planCard, removePlanCard, listRenewals, switchToFree,
} from '../backend';
import { ICheck, ICard, IShield } from '../components/Icons';
import { toast, Spinner, Empty, Confirm } from '../components/Ui';
import PaymentSheet from '../components/PaymentSheet';
import SuccessPanel from '../components/SuccessPanel';
import { money } from '../lib/money';
import { date } from '../lib/format';
import { storeLabel } from '../lib/site';
import { downgradeConsequences, moveDownBlocked, planRank } from '../lib/plans';
import { planPrice, planMoney, planCurrency, yearlyMonths, yearlySaving } from '../lib/planPricing';
import { isUpgrade, daysLeft, usableCredit } from '../lib/upgrade';
import { GRACE_DAYS, RETRY_DAYS, renewal } from '../lib/subscription';

const DAY = 86_400_000;
const PROVIDER_NAME = { paystack: 'Paystack', flutterwave: 'Flutterwave', simulated: 'test mode' };
const plus = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString();
const cardExpired = (c) => c?.expYear && c?.expMonth && new Date(c.expYear, c.expMonth) <= new Date();

/**
 * Plan changes go through the same payment path a customer uses. Anything
 * paid opens a checkout, and the plan only moves once that payment settles:
 * in test mode a click, with a provider connected a real card or transfer.
 *
 * Moving up can happen any time, with the unused part of this period taken
 * off. Moving down only once the paid time has stopped, by cancelling or by
 * running out, and only once the stock fits the smaller plan. Paying for the
 * plan already running only opens four days before it runs out; until then
 * it is just the current plan. The database enforces all three; this page
 * explains them before anyone tries.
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
  const [confirmUncard, setConfirmUncard] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [card, setCard] = useState(null);
  const [tries, setTries] = useState([]);
  const [done, setDone] = useState(null);                // what just got paid, for the success screen
  // What the time left on this plan is worth against a bigger one. The same
  // for every plan above this one, so it is asked once, of the biggest.
  const [credit, setCredit] = useState(0);

  const current = PLANS[dealership.plan] || PLANS.free;
  const paidPlan = planPrice(current.id) > 0;
  const cur = { currency: planCurrency() };
  const left = daysLeft(dealership);
  const freeMonth = !dealership.planReference && left > 0 && paidPlan;
  const cancelled = dealership.planStatus === 'cancelled';
  const unpaid = dealership.planStatus === 'unpaid' && paidPlan;
  const renewsAt = dealership.planRenewsAt;
  const { open: renewOpen, opensAt } = renewal(dealership);
  const used = vehicles.length;
  const cap = current.listings;
  const pct = cap === Infinity ? 0 : Math.min(100, Math.round((used / cap) * 100));

  useEffect(() => {
    if (dealership.plan === 'scale') { setCredit(0); return undefined; }
    let live = true;
    upgradeCredit('scale').then((c) => { if (live) setCredit(c); }).catch(() => {});
    return () => { live = false; };
  }, [dealership.plan, dealership.planRenewsAt, dealership.planReference]);

  const loadExtras = useCallback(async () => {
    const [h, c, t] = await Promise.all([
      listPayments(dealership.id).catch(() => []),
      planCard(dealership.id).catch(() => null),
      listRenewals(dealership.id, 20).catch(() => []),
    ]);
    setHistory(h);
    setCard(c);
    setTries(t);
  }, [dealership.id]);

  useEffect(() => {
    paymentsMode().then((m) => setProvider(m.provider)).catch(() => {});
    loadExtras();
  }, [loadExtras]);

  // The latest try at this renewal date, if the card has been tried and it did not go through.
  const lastTry = tries.find((r) => Date.parse(r.periodEnds) === Date.parse(renewsAt || ''));
  const failed = lastTry && !['paid', 'pending'].includes(lastTry.outcome) ? lastTry : null;

  /** What moving to `id` costs today, with the unused part of this period taken off an upgrade. */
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
      return left > 0 ? `${base}, added on after ${date(renewsAt)}.` : `${base}, starting today.`;
    }
    if (!isUpgrade(dealership.plan, plan.id)) {
      return left > 0 ? `${base}. You move to ${plan.name} straight away, and your ${days} left carry over.` : `${base}, starting today.`;
    }
    if (freeMonth) {
      return `${base}. You are on ${plan.name} from now, and the ${unit} you pay for starts when your free days end on ${date(renewsAt)}.`;
    }
    const off = usableCredit(credit, planPrice(plan.id, term));
    if (off > 0) return `${base}, starting today. ${money(off, cur)} comes off for the part of ${current.name} you have not used.`;
    return `${base}, starting today.`;
  };

  // A plan that would turn something off asks first, in its own words. Moving
  // up never loses anything, and renewing takes nothing away, so neither asks.
  const choose = (plan) => {
    if (plan.id === dealership.plan && !renewOpen) return;
    if (plan.id === dealership.plan || isUpgrade(dealership.plan, plan.id)) { applyChoice(plan); return; }
    const blocked = moveDownBlocked(dealership, vehicles, plan);
    if (blocked) { toast(blocked, 'error'); return; }
    const consequences = downgradeConsequences(dealership, vehicles, plan);
    if (consequences.length > 0) { setConfirmPlan({ plan, consequences }); return; }
    applyChoice(plan);
  };

  const applyChoice = async (plan) => {
    setConfirmPlan(null);
    setBusy(plan.id);
    try {
      if (planPrice(plan.id) === 0) {
        await switchToFree();
        await reload();
        await loadExtras();
        setDone({ free: true, plan });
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

  // Cancelling hides the storefront and keeps everything behind it, and stops
  // the card being charged. Coming back is free while the time already paid
  // for is still running; past that it is a payment.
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

  const uncard = async () => {
    setConfirmUncard(false);
    setBusy('card');
    try {
      await removePlanCard();
      await loadExtras();
      toast('Card removed. Your plan will not renew by itself', 'info');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  // Free to switch back on only while the time already paid for is running.
  const canResume = cancelled && (!renewsAt || new Date(renewsAt) > new Date());

  if (payment && pendingPlan) {
    return (
      <PaymentSheet
        payment={payment}
        provider={provider}
        title={`${pendingPlan.name} plan`}
        summary={whatHappens(pendingPlan)}
        renewable
        onPaid={async (settled) => {
          // The payment settling is what moved the plan, its date and its
          // limits, all in the database. This only shows it.
          const plan = pendingPlan;
          const renewed = plan.id === dealership.plan && !unpaid;
          setPayment(null);
          setPendingPlan(null);
          await reload();
          await loadExtras();
          setDone({ plan, settled, renewed });
        }}
        onCancel={() => { setPayment(null); setPendingPlan(null); }}
      />
    );
  }

  return (
    <>
      {done && (
        done.free ? (
          <SuccessPanel
            title="Plan changed"
            headline="You are on Free"
            message="Your storefront is live, with up to 5 listings and enquiries. Nothing is ever charged on Free."
            facts={['Taking payments online, hire and the finance calculator are off, since Free does not include them.', 'Upgrade whenever you outgrow it.']}
            onClose={() => setDone(null)}
            action="Back to billing"
          />
        ) : (
          <SuccessPanel
            title="Payment received"
            headline={done.renewed ? `Your ${done.plan.name} plan is renewed` : `You are on ${done.plan.name}`}
            amount={money(done.settled.amount, { currency: done.settled.currency })}
            amountNote={done.settled.detail?.term === 'year' ? 'for a year' : 'for a month'}
            message={renewsAt ? `It runs until ${date(renewsAt)}.` : undefined}
            facts={[
              done.settled.cardKept && card
                ? `It renews by itself on ${date(renewsAt)}, on ${card.brand} ending ${card.last4}. We email you a week before.`
                : 'It will not renew by itself. We email you a week before it runs out, so you can pay again.',
              `A receipt is on its way to ${dealership.email || 'your email'}.`,
            ]}
            reference={done.settled.reference}
            onClose={() => setDone(null)}
            action="Back to billing"
          />
        )
      )}

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Your plan</div>
            <div className="sec-s">
              Member since {date(dealership.createdAt)}.
              {renewsAt && paidPlan && !cancelled && ` ${card ? 'Renews' : 'Runs until'} ${date(renewsAt)}.`}
              {unpaid && ' Not paid for yet, so your storefront is closed.'}
            </div>
          </div>
          <span className={`pill ${unpaid ? 'pill-amber' : 'pill-accent'}`}>{current.name}{unpaid ? ' · not paid' : ''}</span>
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
                {paidPlan ? planMoney(current.id) : 'Free'}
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

      {/* ── Never paid for ─────────────────────────────────────────── */}
      {unpaid && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">Your storefront opens when you pay</div>
              <div className="sec-s">
                You picked {current.name} when you signed up. Customers see your storefront as soon as the first
                payment goes through, or straight away if you move to Free.
              </div>
            </div>
          </div>
          <div className="sec-bd" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => choose(current)} disabled={Boolean(busy)}>
              {busy === current.id ? <Spinner size={14} /> : `Pay for ${current.name} · ${money(priceFor(current.id), cur)}`}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => choose(PLANS.free)} disabled={Boolean(busy)}>
              {busy === 'free' ? <Spinner size={14} /> : 'Move to Free'}
            </button>
          </div>
        </div>
      )}

      {/* ── Renewing ──────────────────────────────────────────────── */}
      {paidPlan && !cancelled && !unpaid && renewsAt && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">{card ? 'Renews automatically' : 'Does not renew by itself'}</div>
              <div className="sec-s">
                {card && failed
                  ? 'The last charge did not go through. We keep trying the card below once a day.'
                  : card
                  ? `On ${date(renewsAt)} we charge the card below ${planMoney(current.id)}, and email you a week before.`
                  : 'Pay by card and tick "Renew automatically" to stop watching the date.'}
              </div>
            </div>
          </div>
          <div className="sec-bd">
            {failed && (
              <div className="renew-fail" role="alert">
                <strong>
                  {failed.outcome === 'needs_you'
                    ? `Your bank wants you to approve this payment yourself.`
                    : `We couldn't charge ${card ? `${card.brand} ending ${card.last4}` : 'your card'} on ${date(failed.attemptedAt)}.`}
                </strong>
                {failed.message && failed.outcome !== 'needs_you' && <span>The bank said: “{failed.message.replace(/[.\s]+$/, '')}”.</span>}
                <span>
                  {Date.now() < Date.parse(plus(renewsAt, GRACE_DAYS))
                    ? `Your storefront stays up until ${date(plus(renewsAt, GRACE_DAYS))}. `
                    : 'Your storefront is paused until a payment goes through. '}
                  {card && Date.now() < Date.parse(plus(renewsAt, RETRY_DAYS))
                    ? `We try again every day until ${date(plus(renewsAt, RETRY_DAYS))}, or pay now with this card or another.`
                    : 'Pay now to bring it back.'}
                </span>
              </div>
            )}

            {card ? (
              <div className="renew-card">
                <span className="renew-card-ic"><ICard /></span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 650 }}>{card.brand} ending {card.last4}</div>
                  <div className="hint" style={{ marginTop: 2 }}>
                    {card.expMonth && card.expYear ? `Expires ${String(card.expMonth).padStart(2, '0')}/${String(card.expYear).slice(-2)}. ` : ''}
                    {cardExpired(card) ? `This card has expired, so it cannot renew your plan. Pay with a new one before ${date(renewsAt)}.` : ''}
                    {card.provider === 'simulated' ? 'A test-mode card: it only renews while payments are in test mode.' : ''}
                  </div>
                </div>
                <div className="renew-card-acts">
                  {/* A different card comes in by paying with it, so only once paying is open. */}
                  {renewOpen && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => choose(current)} disabled={Boolean(busy)}>
                      Use a different card
                    </button>
                  )}
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirmUncard(true)} disabled={Boolean(busy)}>
                    {busy === 'card' ? <Spinner size={13} /> : 'Remove'}
                  </button>
                </div>
              </div>
            ) : renewOpen ? (
              <button type="button" className="btn btn-primary" onClick={() => choose(current)} disabled={Boolean(busy)}>
                {busy === current.id ? <Spinner size={14} /> : `Renew now · ${money(priceFor(current.id), cur)}`}
              </button>
            ) : null}
            {!renewOpen && opensAt && (
              <p className="hint" style={{ marginTop: card ? 12 : 0 }}>
                {card
                  ? `To switch to a different card, pay with it from ${date(opensAt)}. It takes over renewing from then on.`
                  : `You can renew from ${date(opensAt)}, four days before it runs out. Until then this is your current plan.`}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Change plan</div>
            <div className="sec-s">
              {provider === 'simulated'
                ? `${brand()} is in test mode. Checkout runs for real, the card does not.`
                : `Paid through ${PROVIDER_NAME[provider] || provider}, by card or bank transfer.`}
              {unpaid
                ? ' Nothing is paid for yet, so any plan is open to you.'
                : ' Upgrade any time. To move to a smaller plan, cancel this one first.'}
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
          {dealership.plan !== 'scale' && (credit > 0 || freeMonth) && (
            <p className="hint" style={{ margin: '0 0 14px' }}>
              {credit > 0
                ? <>Upgrading now takes <strong>{money(credit, cur)}</strong> off: the part of this {current.name} period you have not used. The new plan starts the day you pay.</>
                : <>This plan has free days left on it. Upgrading keeps them.</>}
            </p>
          )}

          <div className="plans">
            {Object.values(PLANS).map((p) => {
              const on = p.id === dealership.plan;
              const down = planRank(p.id) < planRank(dealership.plan);
              const blocked = down ? moveDownBlocked(dealership, vehicles, p) : null;
              // The plan already running is only a button once paying for it is open.
              const resting = on && !renewOpen;
              return (
                <div key={p.id} className={`plan${on ? ' on' : ''}`}>
                  <div className="spread">
                    <span className="plan-name">{p.name}</span>
                    {on && <span className={`pill ${unpaid ? 'pill-amber' : 'pill-accent'}`}>{cancelled ? 'Cancelled' : unpaid ? 'Not paid' : 'Current'}</span>}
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
                  <div style={{ marginTop: 'auto' }}>
                    <button
                      type="button"
                      className={`btn btn-block ${(on && !unpaid) || down ? 'btn-ghost' : 'btn-primary'}`}
                      disabled={resting || busy === p.id || Boolean(blocked)}
                      onClick={() => choose(p)}
                    >
                      {busy === p.id ? <Spinner size={14} />
                        : resting ? 'Current plan'
                        : on ? `${unpaid ? 'Pay' : cancelled ? 'Subscribe again' : 'Renew'} · ${money(priceFor(p.id), cur)}`
                        : blocked ? (blocked.startsWith('Cancel') ? 'Cancel your plan first' : 'Too small for your stock')
                        : planPrice(p.id) === 0 ? 'Move to Free'
                        : down ? `Move to ${p.name} · ${money(priceFor(p.id), cur)}`
                        : `Upgrade · ${money(priceFor(p.id), cur)}`}
                    </button>
                    {blocked && <p className="hint plan-why">{blocked}</p>}
                    {resting && opensAt && (
                      <p className="hint plan-why">
                        {cancelled
                          ? `Paid up to ${date(renewsAt)}. Put your storefront back below, at no cost.`
                          : `Renewing opens on ${date(opensAt)}.`}
                      </p>
                    )}
                  </div>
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
                        {p.detail?.auto && <span className="pill pill-grey" style={{ marginLeft: 6 }}>renewed itself</span>}
                        {p.detail?.intent === 'deposit' && <span className="pill pill-grey" style={{ marginLeft: 6 }}>deposit</span>}
                        {(p.provider === 'transfer' || p.detail?.method === 'transfer') && <span className="pill pill-grey" style={{ marginLeft: 6 }}>transfer</span>}
                        {/* Two checkouts for one order, both paid: this one is the extra, to give back. */}
                        {p.detail?.overpaid && p.status === 'paid' && <span className="pill pill-red" style={{ marginLeft: 6 }}>paid twice · refund this one</span>}
                      </td>
                      <td className="mono">{money(p.amount, { currency: p.currency })}</td>
                      <td>
                        <span className={`pill ${p.status === 'paid' ? 'pill-green' : ['pending', 'refunding'].includes(p.status) ? 'pill-amber' : p.status === 'failed' ? 'pill-red' : 'pill-grey'}`}>
                          <span className="pill-dot" />{p.status === 'failed' ? 'declined' : p.status === 'refunding' ? 'refund in progress' : p.status}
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
                : `Card numbers never touch ${brand()}; they go straight to ${PROVIDER_NAME[provider] || 'the provider'}. A card kept for renewing is held as a token only ${PROVIDER_NAME[provider] || 'the provider'} can charge, and we show you its last four digits.`}
            </span>
          </p>
          <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 8 }}>
            <IShield />
            <span>Every payment here is stored securely. Only your dealership and {brand()} staff can see it.</span>
          </p>
        </div>
      </div>

      {paidPlan && !unpaid && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">{cancelled ? 'Your subscription is cancelled' : 'Cancelling'}</div>
              <div className="sec-s">
                {cancelled
                  ? 'Your storefront is hidden from customers, and nothing is charged. Everything behind it is exactly as you left it.'
                  : 'Stopping hides your storefront and stops the renewals. It does not delete anything.'}
              </div>
            </div>
          </div>
          <div className="sec-bd">
            {cancelled ? (
              <>
                <p className="hint" style={{ marginBottom: 14 }}>
                  {!canResume
                    ? 'The time you paid for has run out, so coming back means subscribing again. Pick a plan above, a smaller one included if your stock fits it.'
                    : renewsAt
                      ? `You have already paid up to ${date(renewsAt)}, so you can switch back on now at no cost, or pick a smaller plan above.`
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
                  {' '}This is also how you move to a smaller plan. Cancelling is limited to once a month.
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
              <strong>{storeLabel(dealership.slug)} stops showing your cars.</strong> Customers will see a short notice
              instead, and nobody can place an order or a booking until you come back.
              {card && <> Your card is not charged again.</>}
              <br /><br />
              Nothing is deleted. Your {used} listing{used !== 1 ? 's' : ''}, your orders and your settings are
              all kept, and your dashboard carries on working.
              {renewsAt && new Date(renewsAt) > new Date() && (
                <> You have already paid up to <strong>{date(renewsAt)}</strong>; there is no refund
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

      {confirmUncard && card && (
        <Confirm
          title="Stop renewing automatically?"
          message={
            <>
              {card.brand} ending {card.last4} comes off your plan, and it will not be charged again.
              <br /><br />
              Your {current.name} plan then runs until <strong>{date(renewsAt)}</strong> and stops there. To keep your
              storefront up past that, pay again before then; we email you a week before.
            </>
          }
          confirmLabel="Remove the card"
          onConfirm={uncard}
          onCancel={() => setConfirmUncard(false)}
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
