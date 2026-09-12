import { useState } from 'react';
import { updateDealership, PLANS } from '../backend';
import { ICheck } from '../components/Icons';
import { toast, Spinner } from '../components/Ui';
import { money, date } from '../lib/format';

export default function Billing({ dealership, vehicles, reload }) {
  const [busy, setBusy] = useState(null);
  const current = PLANS[dealership.plan] || PLANS.starter;

  const choose = async (planId) => {
    if (planId === dealership.plan) return;
    setBusy(planId);
    try {
      await updateDealership(dealership.id, { plan: planId });
      await reload();
      toast(`Switched to ${PLANS[planId].name}`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
  };

  const used = vehicles.length;
  const cap = current.listings;
  const pct = cap === Infinity ? 0 : Math.min(100, Math.round((used / cap) * 100));

  return (
    <>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Your plan</div>
            <div className="sec-s">Member since {date(dealership.createdAt)}.</div>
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
                {money(current.price)}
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
            <div className="sec-s">Switch any time. In this demo the change applies instantly, with no card needed.</div>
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
                  <div className="plan-price mono">{money(p.price)}<span> /mo</span></div>
                  <div className="plan-feats">
                    {p.features.map((f) => (
                      <span className="plan-feat" key={f}><ICheck />{f}</span>
                    ))}
                  </div>
                  <button
                    className={`btn btn-block ${on ? 'btn-ghost' : 'btn-primary'}`}
                    style={{ marginTop: 'auto' }}
                    disabled={on || busy === p.id || tooSmall}
                    onClick={() => choose(p.id)}
                    title={tooSmall ? `You have ${used} listings — more than this plan allows` : undefined}
                  >
                    {busy === p.id ? <Spinner size={14} />
                      : on ? 'Current plan'
                      : tooSmall ? 'Too small for your inventory'
                      : `Switch to ${p.name}`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
