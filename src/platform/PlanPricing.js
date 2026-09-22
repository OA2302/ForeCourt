import { useState } from 'react';
import { setPlanPricing } from '../backend';
import { applyPricing, planPrices, planCurrency, yearlyMonths } from '../lib/planPricing';
import { CURRENCIES, money } from '../lib/money';
import { toast, Spinner, Confirm } from '../components/Ui';
import { ICheck } from '../components/Icons';

const PLAN_IDS = ['starter', 'growth', 'scale'];
const NAMES = { starter: 'Starter', growth: 'Growth', scale: 'Scale' };

/**
 * What the platform charges for its own plans, and in what.
 *
 * The prices were written into the app and into the database, which meant
 * changing one was a deploy and forgetting the other was a way to sell Scale
 * for the price of Starter. They are one row in platform_settings now, and
 * the database still decides whether a payment was enough — this only sets
 * the number.
 *
 * Changing the currency does not convert anything. 49 dollars becomes 49
 * naira, which is almost certainly not what anyone means, so the form says so
 * before it saves rather than after.
 */
export default function PlanPricing({ onSaved }) {
  const [prices, setPrices] = useState(() => {
    const p = planPrices();
    return Object.fromEntries(PLAN_IDS.map((id) => [id, String(p[id] ?? 0)]));
  });
  const [currency, setCurrency] = useState(planCurrency);
  const [months, setMonths] = useState(() => String(yearlyMonths()));
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const was = { prices: planPrices(), currency: planCurrency(), months: yearlyMonths() };
  const changingCurrency = currency !== was.currency;
  const dirty = changingCurrency
    || Number(months) !== was.months
    || PLAN_IDS.some((id) => Number(prices[id]) !== Number(was.prices[id]));

  const problem = () => {
    for (const id of PLAN_IDS) {
      const n = Number(prices[id]);
      if (!Number.isFinite(n) || n < 0 || n !== Math.round(n)) return `The ${NAMES[id]} price has to be a whole number.`;
    }
    const m = Number(months);
    if (!Number.isFinite(m) || m < 1 || m > 12) return 'A year has to cost between 1 and 12 months.';
    return null;
  };

  const save = async () => {
    setAsking(false);
    const bad = problem();
    if (bad) { toast(bad, 'error'); return; }
    setBusy(true);
    try {
      const saved = await setPlanPricing({
        prices: Object.fromEntries(PLAN_IDS.map((id) => [id, Number(prices[id])])),
        currency,
        yearlyMonths: Number(months),
      });
      applyPricing({ prices: saved.prices, currency: saved.currency, yearlyMonths: saved.yearlyMonths });
      // Prices are read at render time from a module, so everything already
      // on screen — the monthly-recurring tile especially — needs telling.
      onSaved?.();
      toast('Saved — this is what everyone is quoted now', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  return (
    <>
      <div className="label" style={{ marginTop: 22, marginBottom: 8 }}>What the plans cost</div>
      <p className="hint" style={{ marginTop: -4, marginBottom: 12 }}>
        Shown on the landing page and charged at checkout. The amount here is the amount taken — a plan at 20
        takes 20, which is how you test with something small.
      </p>

      <div className="price-grid">
        {PLAN_IDS.map((id) => (
          <div className="field" key={id}>
            <label className="label" htmlFor={`price-${id}`}>{NAMES[id]} · per month</label>
            <input id={`price-${id}`} className="input mono" inputMode="numeric" disabled={busy}
              value={prices[id]} onChange={(e) => setPrices({ ...prices, [id]: e.target.value.replace(/[^\d]/g, '') })} />
            <span className="hint">
              {money(Number(prices[id]) || 0, { currency })} a month
              {Number(prices[id]) > 0 && <> · {money(Number(prices[id]) * (Number(months) || 11), { currency })} a year</>}
            </span>
          </div>
        ))}

        <div className="field">
          <label className="label" htmlFor="price-currency">Billed in</label>
          <select id="price-currency" className="input" value={currency} disabled={busy}
            onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}</option>)}
          </select>
          <span className="hint">
            {changingCurrency
              ? <span style={{ color: 'var(--amber)' }}>The figures above are not converted — check them.</span>
              : 'What dealerships pay you in. Nothing to do with what they charge their own customers.'}
          </span>
        </div>

        <div className="field">
          <label className="label" htmlFor="price-months">A year costs</label>
          <input id="price-months" className="input mono" inputMode="numeric" disabled={busy}
            value={months} onChange={(e) => setMonths(e.target.value.replace(/[^\d]/g, ''))} />
          <span className="hint">
            months instead of 12{Number(months) < 12 && Number(months) >= 1
              ? ` — ${12 - Number(months)} month${12 - Number(months) === 1 ? '' : 's'} free on a yearly plan`
              : ''}.
          </span>
        </div>
      </div>

      {dirty && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={() => (changingCurrency ? setAsking(true) : save())} disabled={busy}>
            {busy ? <Spinner size={14} /> : <><ICheck />Save pricing</>}
          </button>
          <button type="button" className="btn btn-ghost" disabled={busy}
            onClick={() => {
              setPrices(Object.fromEntries(PLAN_IDS.map((id) => [id, String(was.prices[id] ?? 0)])));
              setCurrency(was.currency);
              setMonths(String(was.months));
            }}>Undo</button>
        </div>
      )}

      {asking && (
        <Confirm
          title={`Bill in ${currency} instead of ${was.currency}?`}
          message={
            <>
              Nothing is converted. The prices will read{' '}
              <strong>{PLAN_IDS.map((id) => money(Number(prices[id]) || 0, { currency })).join(', ')}</strong>
              {' '}— if those were meant to be {was.currency} figures, they are now worth something very different.
              <br /><br />
              Dealerships part-way through a subscription keep the days they have already paid for. Their next
              payment is in the new currency at the new price.
            </>
          }
          confirmLabel={`Bill in ${currency}`}
          onConfirm={save}
          onCancel={() => setAsking(false)}
        />
      )}
    </>
  );
}
