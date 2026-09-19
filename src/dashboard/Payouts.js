import { useState, useEffect, useCallback } from 'react';
import {
  LIVE, getPayout, listPayoutBanks, resolvePayoutAccount, payIntoBank, saveOwnPaymentKeys, clearPayout,
  payoutWebhookUrl, paymentsMode,
} from '../backend';
import { ICheck, IShield } from '../components/Icons';
import { toast, Spinner, Confirm } from '../components/Ui';
import { canPayIntoBank, keyProblem, payoutSummary } from '../lib/payouts';
import { planFor } from '../lib/plans';
import { date } from '../lib/format';

const WHERE_KEYS = {
  paystack: 'Paystack dashboard → Settings → API Keys & Webhooks.',
  stripe: 'Stripe dashboard → Developers → API keys.',
};

function CopyBox({ value }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); toast('Copied', 'success'); }
    catch { toast('Select it and copy it by hand', 'info'); }
  };
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <input className="input mono" value={value} readOnly onFocus={(e) => e.target.select()} style={{ fontSize: 12.5 }} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={copy}>Copy</button>
    </div>
  );
}

/**
 * How a dealership gets paid. Two ways, its choice:
 *   - into its bank account: Forecourt's Paystack takes the payment and pays
 *     it straight in. Nothing to sign up for — just a bank and a number;
 *   - through its own Paystack or Stripe: it pastes its keys, and customers'
 *     money lands in its own account and dashboard.
 * Either way the money is the dealer's, not held by Forecourt. The keys are
 * checked with the provider and locked away by the payments function — this
 * page never sees one again after it's sent.
 */
export default function Payouts({ dealership }) {
  const [payout, setPayout] = useState(undefined);   // undefined while loading, null when not set up
  const [mode, setMode] = useState({ provider: 'simulated', commission: 0 });
  const [choosing, setChoosing] = useState(null);    // 'bank' | 'keys' | null
  const [confirmStop, setConfirmStop] = useState(false);

  const bankOk = canPayIntoBank(dealership.currency);
  const plan = planFor(dealership);
  const takesMoney = plan.deposits || plan.rentals;

  const load = useCallback(async () => {
    const [p, m] = await Promise.all([getPayout(dealership.id), paymentsMode().catch(() => ({}))]);
    setPayout(p || null);
    setMode({ provider: m.provider || 'simulated', commission: Number(m.commission) || 0 });
  }, [dealership.id]);

  useEffect(() => { load(); }, [load]);

  const saved = (p, message) => { setPayout(p); setChoosing(null); toast(message, 'success'); };

  const stop = async () => {
    try { await clearPayout(dealership.id); setPayout(null); toast('Stopped — nothing is set up now', 'info'); }
    catch (e) { toast(e.message, 'error'); }
    setConfirmStop(false);
  };

  if (payout === undefined) return <div style={{ padding: 40, display: 'grid', placeItems: 'center' }}><Spinner /></div>;

  const own = payout && payout.method !== 'bank';

  return (
    <div style={{ maxWidth: 820 }}>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">How you get paid</div>
            <div className="sec-s">Where your customers’ deposits, hire payments and purchases go. The money is yours — Forecourt never holds it.</div>
          </div>
          <span className={`pill ${payout ? 'pill-green' : 'pill-amber'}`}>
            <span className="pill-dot" />{payout ? 'set up' : 'not set up'}
          </span>
        </div>
        <div className="sec-bd">
          {!takesMoney && (
            <div className="notice" style={{ marginBottom: 14 }}>
              <span>Your plan doesn’t take payments online yet — upgrade to Starter or above to take deposits. You can still set this up now.</span>
            </div>
          )}

          {payout ? (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="provider-mark">{payout.method === 'bank' ? '🏦' : '🔑'}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 650 }}>{payout.method === 'bank' ? 'Paid straight into your bank' : 'Paid into your own account'}</div>
                  <div className="hint" style={{ fontSize: 13 }}>{payoutSummary(payout)}</div>
                  {payout.updatedAt && <div className="hint">Since {date(payout.updatedAt)}</div>}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChoosing(payout.method === 'bank' ? 'bank' : 'keys')}>Change</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmStop(true)}>Stop</button>
              </div>
              {own && (
                <div style={{ marginTop: 16 }}>
                  <div className="label" style={{ marginBottom: 6 }}>Your webhook address</div>
                  <CopyBox value={payoutWebhookUrl(dealership.id)} />
                  <p className="hint" style={{ marginTop: 6 }}>
                    It’s how {payout.method === 'stripe' ? 'Stripe' : 'Paystack'} tells us a payment went through, so the order is marked paid on its own.
                    {payout.method === 'stripe'
                      ? ' In Stripe: Developers → Webhooks → Add endpoint, paste this, and choose the event checkout.session.completed.'
                      : ' In Paystack: Settings → API Keys & Webhooks, paste it into Webhook URL, and save.'}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="notice" style={{ margin: 0 }}>
              <span>
                <strong>Not set up yet.</strong> Until you choose below, online payments from your customers are collected by Forecourt and paid out to you by hand.
              </span>
            </div>
          )}

          {mode.provider === 'simulated' && (
            <div className="notice quiet" style={{ marginTop: 14 }}>
              <span>Forecourt is in test mode, so no real money moves yet. Set this up now and it takes over the moment payments go live.</span>
            </div>
          )}
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">{payout ? 'Change how you get paid' : 'Choose how you get paid'}</div>
            <div className="sec-s">Pick one. You can switch whenever you like.</div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="provider-picks">
            <button type="button" className={`provider-pick${choosing === 'bank' ? ' on' : ''}`}
              onClick={() => setChoosing('bank')} disabled={!bankOk} aria-pressed={choosing === 'bank'}>
              <span className="provider-mark">🏦</span>
              <span>
                <strong>Straight into my bank</strong>
                <span className="hint">
                  {bankOk
                    ? 'Easiest. Add your bank and account number — Paystack pays each payment in, usually the next working day.'
                    : `For naira storefronts. On ${dealership.currency}, use your own Paystack or Stripe instead.`}
                </span>
              </span>
              {payout?.method === 'bank' && <ICheck />}
            </button>
            <button type="button" className={`provider-pick${choosing === 'keys' ? ' on' : ''}`}
              onClick={() => setChoosing('keys')} aria-pressed={choosing === 'keys'}>
              <span className="provider-mark">🔑</span>
              <span>
                <strong>My own Paystack or Stripe</strong>
                <span className="hint">If your business already has one. Payments land in your own account and show in its dashboard.</span>
              </span>
              {own && <ICheck />}
            </button>
          </div>

          {choosing === 'bank' && <BankForm dealership={dealership} commission={mode.commission} onSaved={(p) => saved(p, 'Done — payments now go straight to your bank')} />}
          {choosing === 'keys' && <KeysForm dealership={dealership} current={own ? payout.method : null} onSaved={(p) => saved(p, 'Connected — payments now go to your own account')} />}
        </div>
      </div>

      {confirmStop && (
        <Confirm
          title="Stop paying into this account?"
          message="New online payments will be collected by Forecourt and paid out to you by hand, until you set this up again. Nothing already paid is affected."
          confirmLabel="Stop"
          onConfirm={stop}
          onCancel={() => setConfirmStop(false)}
        />
      )}
    </div>
  );
}

function BankForm({ dealership, commission, onSaved }) {
  const [banks, setBanks] = useState(null);
  const [problem, setProblem] = useState('');
  const [bankCode, setBankCode] = useState('');
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listPayoutBanks()
      .then((b) => { if (!cancelled) setBanks([...b].sort((x, y) => x.name.localeCompare(y.name))); })
      .catch((e) => { if (!cancelled) { setBanks([]); setProblem(e.message); } });
    return () => { cancelled = true; };
  }, []);

  // A different bank or number means the name shown no longer belongs to it.
  useEffect(() => { setName(''); }, [bankCode, number]);

  const check = async () => {
    if (!bankCode) { toast('Pick your bank', 'error'); return; }
    if (!/^\d{10}$/.test(number)) { toast('A Nigerian account number is 10 digits', 'error'); return; }
    setBusy(true);
    try { setName(await resolvePayoutAccount({ bankCode, accountNumber: number })); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    try { onSaved(await payIntoBank({ dealershipId: dealership.id, bankCode, accountNumber: number })); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  if (banks === null) return <div style={{ padding: 24, display: 'grid', placeItems: 'center' }}><Spinner /></div>;
  if (problem) return <div className="notice" style={{ marginTop: 16, marginBottom: 0 }}><span>{problem}</span></div>;

  return (
    <div style={{ marginTop: 18, display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div className="field">
          <label className="label" htmlFor="po-bank">Your bank</label>
          <select id="po-bank" className="input" value={bankCode} onChange={(e) => setBankCode(e.target.value)} disabled={busy}>
            <option value="">Choose…</option>
            {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="po-number">Account number</label>
          <input id="po-number" className="input mono" inputMode="numeric" maxLength={10} placeholder="0123456789"
            value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 10))} disabled={busy} />
        </div>
      </div>

      {name ? (
        <div className="notice quiet" style={{ margin: 0, display: 'flex' }}>
          <ICheck />
          <span>This account is in the name of <strong>{name}</strong>. Is that you?</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>
            {busy ? <Spinner size={13} /> : 'Yes, pay into this account'}
          </button>
        </div>
      ) : (
        <div>
          <button type="button" className="btn btn-primary" onClick={check} disabled={busy || !bankCode || number.length !== 10}>
            {busy ? <Spinner size={14} /> : 'Check the account'}
          </button>
        </div>
      )}

      <p className="hint">
        Paystack’s own fee comes out of each payment{commission > 0 ? `, and Forecourt keeps ${commission}%` : ''}.
        You don’t need a Paystack account of your own. {LIVE ? '' : 'Demo mode: no real bank is checked.'}
      </p>
    </div>
  );
}

function KeysForm({ dealership, current, onSaved }) {
  const [provider, setProvider] = useState(current || 'paystack');
  const [secretKey, setSecretKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const problem = keyProblem(provider, secretKey, webhookSecret);
    if (problem) { toast(problem, 'error'); return; }
    setBusy(true);
    try {
      const p = await saveOwnPaymentKeys({ dealershipId: dealership.id, provider, secretKey: secretKey.trim(), webhookSecret: webhookSecret.trim() });
      // Gone from this page the moment it's accepted — never shown again.
      setSecretKey(''); setWebhookSecret('');
      onSaved(p);
    } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  return (
    <form onSubmit={save} style={{ marginTop: 18, display: 'grid', gap: 14 }} autoComplete="off">
      <div className="stepper" style={{ width: 'fit-content' }} role="group" aria-label="Payment provider">
        {['paystack', 'stripe'].map((p) => (
          <button key={p} type="button" className={provider === p ? 'on' : ''} onClick={() => setProvider(p)} disabled={busy}
            style={{ padding: '7px 16px', fontWeight: 600, fontSize: 13, background: provider === p ? 'var(--surface)' : 'transparent' }}>
            {p === 'paystack' ? 'Paystack' : 'Stripe'}
          </button>
        ))}
      </div>

      <div className="field">
        <label className="label" htmlFor="po-key">Secret key</label>
        <input id="po-key" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
          placeholder="sk_live_…" value={secretKey} onChange={(e) => setSecretKey(e.target.value)} disabled={busy} />
        <span className="hint">In your {WHERE_KEYS[provider]} Use the secret key (sk_…), not the public one (pk_…).</span>
      </div>

      {provider === 'stripe' && (
        <div className="field">
          <label className="label" htmlFor="po-whsec">Webhook signing secret</label>
          <input id="po-whsec" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
            placeholder="whsec_…" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} disabled={busy} />
          <span className="hint">Stripe → Developers → Webhooks → Add endpoint with the address below, then reveal its signing secret.</span>
        </div>
      )}

      <div className="field">
        <span className="label">Webhook address {provider === 'paystack' ? '(paste into Paystack → Settings → API Keys & Webhooks)' : '(for the Stripe endpoint)'}</span>
        <CopyBox value={payoutWebhookUrl(dealership.id)} />
      </div>

      <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
        <IShield />
        <span>
          We check the key with {provider === 'stripe' ? 'Stripe' : 'Paystack'} before keeping it, then lock it away where no
          browser can read it — it’s never shown again, not even to you. Only its last four characters stay in view.
        </span>
      </p>

      <div>
        <button type="submit" className="btn btn-primary" disabled={busy || !secretKey.trim()}>
          {busy ? <Spinner size={14} /> : `Connect ${provider === 'stripe' ? 'Stripe' : 'Paystack'}`}
        </button>
      </div>
    </form>
  );
}
