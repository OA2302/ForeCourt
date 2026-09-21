import { useState, useEffect, useCallback } from 'react';
import { brand } from '../lib/brand';
import { updateDealership, startPayment, listPayments, paymentsMode, PLANS } from '../backend';
import { ICheck, ICard, IShield } from '../components/Icons';
import { toast, Spinner, Empty, Confirm } from '../components/Ui';
import PaymentSheet from '../components/PaymentSheet';
import { money } from '../lib/money';
import { date } from '../lib/format';
import { downgradeConsequences, planChangePatch } from '../lib/plans';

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

  const current = PLANS[dealership.plan] || PLANS.free;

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
    if (plan.id === dealership.plan) return;
    const consequences = downgradeConsequences(dealership, vehicles, plan);
    if (consequences.length > 0) { setConfirmPlan({ plan, consequences }); return; }
    applyChoice(plan);
  };

  const applyChoice = async (plan) => {
    setConfirmPlan(null);
    setBusy(plan.id);
    try {
      if (plan.price === 0) {
        await updateDealership(dealership.id, planChangePatch(dealership, plan));
        await reload();
        toast(`Switched to ${plan.name}`, 'success');
      } else {
        const opened = await startPayment({
          kind: 'plan',
          dealershipId: dealership.id,
          amount: plan.price,
          currency: 'USD',                       // Forecourt bills its own plans in one currency
          email: dealership.email,
          detail: { plan: plan.id, dealership: dealership.name },
        });
        setPendingPlan(plan);
        setPayment(opened);
      }
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
  };

  const used = vehicles.length;
  const cap = current.listings;
  const pct = cap === Infinity ? 0 : Math.min(100, Math.round((used / cap) * 100));

  if (payment && pendingPlan) {
    return (
      <PaymentSheet
        payment={payment}
        provider={provider}
        title={`${pendingPlan.name} plan`}
        summary={`${money(pendingPlan.price)} a month for ${dealership.name}.`}
        onPaid={async () => {
          // The payment settling is what moves plan/plan_status server-side;
          // this follow-up only turns off whatever the new plan doesn't include.
          await updateDealership(dealership.id, planChangePatch(dealership, pendingPlan));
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
              {dealership.planRenewsAt && current.price > 0 && ` Renews ${date(dealership.planRenewsAt)}.`}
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
                {current.price === 0 ? 'Free' : money(current.price)}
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
                ? `${brand()} is in test mode — checkout runs for real, the card does not.`
                : `Paid by card through ${provider}. Cancel or change whenever you like.`}
            </div>
          </div>
        </div>
        <div className="sec-bd">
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
                    {p.price === 0 ? 'Free' : money(p.price)}
                    {p.price > 0 && <span> /mo</span>}
                  </div>
                  <div className="plan-feats">
                    {p.features.map((f) => (
                      <span className="plan-feat" key={f}><ICheck />{f}</span>
                    ))}
                  </div>
                  <button
                    className={`btn btn-block ${on ? 'btn-ghost' : 'btn-primary'}`}
                    style={{ marginTop: 'auto' }}
                    disabled={on || busy === p.id || tooSmall}
                    onClick={() => choose(p)}
                    title={tooSmall ? `You have ${used} listings — more than this plan allows` : undefined}
                  >
                    {busy === p.id ? <Spinner size={14} />
                      : on ? 'Current plan'
                      : tooSmall ? 'Too small for your inventory'
                      : p.price === 0 ? 'Move to Free'
                      : `Upgrade · ${money(p.price)}/mo`}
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
            <div className="sec-s">Everything charged through {brand()} — your plan, and money customers paid you.</div>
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
                ? 'No card details are stored anywhere — test mode never sends anything to a bank.'
                : `Card details never touch ${brand()}; they go straight to the provider.`}
            </span>
          </p>
          <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 8 }}>
            <IShield />
            <span>Every payment here is stored securely — only your dealership and {brand()} staff can see it.</span>
          </p>
        </div>
      </div>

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
