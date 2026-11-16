import { useState, useEffect, useCallback } from 'react';
import { brand } from '../lib/brand';
import {
  LIVE, getPayout, listPayoutBanks, resolvePayoutAccount, payIntoBank, saveOwnPaymentKeys, clearPayout,
  payoutWebhookUrl, paymentsMode, transferAccount, saveTransferAccount, clearTransferAccount,
} from '../backend';
import { ICheck, IShield, IBank } from '../components/Icons';
import { toast, Spinner, Confirm } from '../components/Ui';
import { canPayIntoBank, keyProblem, publicKeyProblem, payoutSummary, needsWebhookSecret, PROVIDER_NAMES, ALL_PAYMENT_OPTIONS } from '../lib/payouts';
import { planFor } from '../lib/plans';
import { date } from '../lib/format';

const WHERE_KEYS = {
  paystack: 'Paystack dashboard → Settings → API Keys & Webhooks.',
  stripe: 'Stripe dashboard → Developers → API keys.',
  flutterwave: 'Flutterwave dashboard → Settings → API.',
};

// Each provider's own name for the second secret, and where it lives.
const WHERE_HOOK = {
  stripe: {
    label: 'Webhook signing secret',
    placeholder: 'whsec_...',
    hint: 'Stripe -> Developers -> Webhooks -> Add endpoint with the address below, then reveal its signing secret.',
  },
  flutterwave: {
    label: 'Secret hash',
    placeholder: 'Anything you like, kept secret',
    hint: 'Flutterwave -> Settings -> Webhooks. Type a secret of your own into "Secret hash", save it there, and paste the same thing here.',
  },
};

const WHERE_WEBHOOK = {
  paystack: ' In Paystack: Settings -> API Keys & Webhooks, paste it into Webhook URL, and save.',
  stripe: ' In Stripe: Developers -> Webhooks -> Add endpoint, paste this, and choose the event checkout.session.completed.',
  flutterwave: ' In Flutterwave: Settings -> Webhooks, paste it into Webhook URL alongside your secret hash, and save.',
};

/** "Paystack, Stripe or Flutterwave" — an ordinary English list, however many. */
const listNames = (ids) => {
  const names = ids.map((id) => PROVIDER_NAMES[id]).filter(Boolean);
  if (names.length <= 1) return names[0] || 'provider';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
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
 *   - into its bank account: the platform's Paystack takes the payment and
 *     pays it straight in. Nothing to sign up for — just a bank and a number;
 *   - through its own Paystack, Flutterwave or Stripe: it pastes its keys, and
 *     customers' money lands in its own account and dashboard.
 * Either way the money is the dealer's, never held by the platform. The keys
 * are checked with the provider and locked away by the payments function —
 * this page never sees one again after it's sent.
 *
 * Which of those appear is the platform's decision, made in the console; the
 * currency decides whether the bank route can work at all.
 */
export default function Payouts({ dealership }) {
  const [payout, setPayout] = useState(undefined);   // undefined while loading, null when not set up
  const [mode, setMode] = useState({ provider: 'simulated', commission: 0, options: ALL_PAYMENT_OPTIONS });
  const [choosing, setChoosing] = useState(null);    // 'bank' | 'keys' | null
  const [confirmStop, setConfirmStop] = useState(false);

  // Forecourt decides which ways of getting paid exist; the currency decides
  // whether the bank route can work here.
  const keyProviders = mode.options.filter((o) => o !== 'bank');
  const bankOffered = mode.options.includes('bank');
  const bankOk = bankOffered && canPayIntoBank(dealership.currency);
  const plan = planFor(dealership);
  const takesMoney = plan.deposits || plan.rentals;

  const load = useCallback(async () => {
    const [p, m] = await Promise.all([getPayout(dealership.id), paymentsMode().catch(() => ({}))]);
    setPayout(p || null);
    setMode({
      provider: m.provider || 'simulated',
      commission: Number(m.commission) || 0,
      options: m.options?.length ? m.options : ALL_PAYMENT_OPTIONS,
    });
  }, [dealership.id]);

  useEffect(() => { load(); }, [load]);

  const saved = (p, message) => { setPayout(p); setChoosing(null); toast(message, 'success'); };

  const stop = async () => {
    try { await clearPayout(dealership.id); setPayout(null); toast('Stopped. Nothing is set up now', 'info'); }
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
            <div className="sec-s">Where your customers’ deposits, hire payments and purchases go. The money is yours. {brand()} never holds it.</div>
          </div>
          <span className={`pill ${payout ? 'pill-green' : 'pill-amber'}`}>
            <span className="pill-dot" />{payout ? 'set up' : 'not set up'}
          </span>
        </div>
        <div className="sec-bd">
          {!takesMoney && (
            <div className="notice" style={{ marginBottom: 14 }}>
              <span>Your plan doesn’t take payments online yet. Upgrade to Starter or above to take deposits. You can still set this up now.</span>
            </div>
          )}

          {payout ? (
            <>
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="provider-mark">{payout.method === 'bank' ? '🏦' : '🔑'}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 650 }}>{payout.method === 'bank' ? 'Paid straight into your bank' : 'Paid into your own account'}</div>
                  <div className="hint" style={{ fontSize: 13 }}>{payoutSummary(payout)}</div>
                  {payout.method === 'flutterwave' && (
                    <div className="hint">
                      {payout.hasPublicKey
                        ? 'Buyers pay by card in a Flutterwave window on your storefront.'
                        : 'No public key yet, so card payments go to Flutterwave’s own page. Press Change to add it.'}
                    </div>
                  )}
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
                    It’s how {PROVIDER_NAMES[payout.method]} tells us a payment went through, so the order is marked paid on its own.
                    {WHERE_WEBHOOK[payout.method] || ''}
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="notice" style={{ margin: 0 }}>
              <span>
                <strong>Not set up yet.</strong> Until you choose below, online payments from your customers are collected by {brand()} and paid out to you by hand.
              </span>
            </div>
          )}

          {mode.provider === 'simulated' && (
            <div className="notice quiet" style={{ marginTop: 14 }}>
              <span>{brand()} is in test mode, so no real money moves yet. Set this up now and it takes over the moment payments go live.</span>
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
            {bankOffered && (
              <button type="button" className={`provider-pick${choosing === 'bank' ? ' on' : ''}`}
                onClick={() => setChoosing('bank')} disabled={!bankOk} aria-pressed={choosing === 'bank'}>
                <span className="provider-mark">🏦</span>
                <span>
                  <strong>Straight into my bank</strong>
                  <span className="hint">
                    {bankOk
                      ? 'Easiest. Add your bank and account number, and Paystack pays each payment in, usually the next working day.'
                      : `For naira storefronts. On ${dealership.currency}, use your own ${listNames(keyProviders)} instead.`}
                  </span>
                </span>
                {payout?.method === 'bank' && <ICheck />}
              </button>
            )}
            {keyProviders.length > 0 && (
              <button type="button" className={`provider-pick${choosing === 'keys' ? ' on' : ''}`}
                onClick={() => setChoosing('keys')} aria-pressed={choosing === 'keys'}>
                <span className="provider-mark">🔑</span>
                <span>
                  <strong>My own {listNames(keyProviders)}</strong>
                  <span className="hint">If your business already has one. Payments land in your own account and show in its dashboard.</span>
                </span>
                {own && <ICheck />}
              </button>
            )}
          </div>

          {choosing === 'bank' && bankOk && <BankForm dealership={dealership} commission={mode.commission} onSaved={(p) => saved(p, 'Done. Payments now go straight to your bank')} />}
          {choosing === 'keys' && keyProviders.length > 0 && (
            <KeysForm dealership={dealership} providers={keyProviders}
              current={own && keyProviders.includes(payout.method) ? payout.method : null}
              onSaved={(p) => saved(p, 'Connected. Payments now go to your own account')} />
          )}
        </div>
      </div>

      <TransferSection dealership={dealership} />

      {confirmStop && (
        <Confirm
          title="Stop paying into this account?"
          message={`New online payments will be collected by ${brand()} and paid out to you by hand, until you set this up again. Nothing already paid is affected.`}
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
        Paystack’s own fee comes out of each payment{commission > 0 ? `, and ${brand()} keeps ${commission}%` : ''}.
        You don’t need a Paystack account of your own. {LIVE ? '' : 'Demo mode: no real bank is checked.'}
      </p>
    </div>
  );
}

function KeysForm({ dealership, providers, current, onSaved }) {
  const [provider, setProvider] = useState(current || providers[0]);
  const [secretKey, setSecretKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const problem = keyProblem(provider, secretKey, webhookSecret) || publicKeyProblem(provider, publicKey, secretKey);
    if (problem) { toast(problem, 'error'); return; }
    setBusy(true);
    try {
      const p = await saveOwnPaymentKeys({
        dealershipId: dealership.id, provider, secretKey: secretKey.trim(), webhookSecret: webhookSecret.trim(),
        publicKey: provider === 'flutterwave' ? publicKey.trim() : '',
      });
      // Gone from this page the moment it's accepted — never shown again.
      setSecretKey(''); setWebhookSecret(''); setPublicKey('');
      onSaved(p);
    } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  return (
    <form onSubmit={save} style={{ marginTop: 18, display: 'grid', gap: 14 }} autoComplete="off">
      {providers.length > 1 && (
        <div className="stepper" style={{ width: 'fit-content' }} role="group" aria-label="Payment provider">
          {providers.map((p) => (
            <button key={p} type="button" className={provider === p ? 'on' : ''} onClick={() => setProvider(p)} disabled={busy}
              style={{ padding: '7px 16px', fontWeight: 600, fontSize: 13, background: provider === p ? 'var(--surface)' : 'transparent' }}>
              {PROVIDER_NAMES[p]}
            </button>
          ))}
        </div>
      )}

      <div className="field">
        <label className="label" htmlFor="po-key">Secret key</label>
        <input id="po-key" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
          placeholder={provider === 'flutterwave' ? 'FLWSECK-…' : 'sk_live_…'}
          value={secretKey} onChange={(e) => setSecretKey(e.target.value)} disabled={busy} />
        <span className="hint">
          In your {WHERE_KEYS[provider]}{' '}
          {provider === 'flutterwave'
            ? 'Use the secret key (FLWSECK-…), not the public one (FLWPUBK-…).'
            : 'Use the secret key (sk_…), not the public one (pk_…).'}
        </span>
      </div>

      {needsWebhookSecret(provider) && (
        <div className="field">
          <label className="label" htmlFor="po-whsec">{WHERE_HOOK[provider].label}</label>
          <input id="po-whsec" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
            placeholder={WHERE_HOOK[provider].placeholder} value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)} disabled={busy} />
          <span className="hint">{WHERE_HOOK[provider].hint}</span>
        </div>
      )}

      {provider === 'flutterwave' && (
        <div className="field">
          <label className="label" htmlFor="po-pub">Public key (optional)</label>
          <input id="po-pub" className="input mono" autoComplete="off" spellCheck={false}
            placeholder="FLWPUBK-…" value={publicKey} onChange={(e) => setPublicKey(e.target.value)} disabled={busy} />
          <span className="hint">
            On the same page as your secret key. With it, buyers pay by card in a Flutterwave window on your
            storefront instead of being sent to Flutterwave’s site.
          </span>
        </div>
      )}

      <div className="field">
        <span className="label">Webhook address</span>
        <CopyBox value={payoutWebhookUrl(dealership.id)} />
        <span className="hint">{(WHERE_WEBHOOK[provider] || '').trim()}</span>
      </div>

      <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start' }}>
        <IShield />
        <span>
          We check the key with {PROVIDER_NAMES[provider]} before keeping it, then lock it away where no
          browser can read it. It’s never shown again, not even to you. Only its last four characters stay in view.
        </span>
      </p>

      <div>
        <button type="submit" className="btn btn-primary" disabled={busy || !secretKey.trim()}>
          {busy ? <Spinner size={14} /> : `Connect ${PROVIDER_NAMES[provider]}`}
        </button>
      </div>
    </form>
  );
}

/**
 * Where buyers send a direct bank transfer, for payments too big for a card
 * or an online transfer. Checked with the bank where the platform's Paystack
 * can do it, so the name a buyer is shown is the bank's, not a typed one.
 *
 * Shown to a buyer only on their own open order, never on the storefront,
 * and every change is emailed to the dealership: changing these details is
 * how a stolen login would steal money, so it is never silent.
 */
function TransferSection({ dealership }) {
  const [account, setAccount] = useState(undefined);
  const [editing, setEditing] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);

  const load = useCallback(async () => {
    setAccount(await transferAccount(dealership.id).catch(() => null));
  }, [dealership.id]);
  useEffect(() => { load(); }, [load]);

  const off = async () => {
    try { await clearTransferAccount(dealership.id); setAccount(null); toast('Buyers can no longer pay you by direct transfer', 'info'); }
    catch (e) { toast(e.message, 'error'); }
    setConfirmOff(false);
  };

  if (account === undefined) return null;

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Direct bank transfers</div>
          <div className="sec-s">
            For payments too big for a card: {dealership.currency === 'NGN' ? 'Paystack stops at ₦10,000,000 in one go.' : 'most providers cap one payment.'}
            {' '}Buyers send it from their bank to yours, and you record it here once it arrives.
          </div>
        </div>
        <span className={`pill ${account ? 'pill-green' : 'pill-grey'}`}>{account ? 'On' : 'Off'}</span>
      </div>
      <div className="sec-bd">
        {account && !editing ? (
          <>
            <div className="renew-card">
              <span className="renew-card-ic"><IBank /></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 650 }}>{account.bankName} · <span className="mono">{account.accountNumber}</span></div>
                <div className="hint" style={{ marginTop: 2 }}>
                  {account.accountName}{account.verified ? ', confirmed with the bank.' : '. Not confirmed with the bank, so buyers are told to check the name before they send.'}
                </div>
              </div>
              <div className="renew-card-acts">
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Change</button>
                <button type="button" className="btn btn-quiet btn-sm" onClick={() => setConfirmOff(true)}>Turn off</button>
              </div>
            </div>
            <p className="hint" style={{ marginTop: 12, display: 'flex', gap: 7, alignItems: 'flex-start' }}>
              <IShield />
              <span>
                Buyers only see these details on their own open order, never on your storefront. When one says they have
                paid, you get an email; look for the money in your banking app, then open the order and choose Record a
                bank transfer. Nothing is marked paid until you do.
              </span>
            </p>
          </>
        ) : (
          <TransferForm
            dealership={dealership}
            current={account}
            onCancel={account ? () => setEditing(false) : null}
            onSaved={(a) => { setAccount(a); setEditing(false); toast('Saved. We have emailed you to confirm the change', 'success'); }}
          />
        )}
      </div>

      {confirmOff && (
        <Confirm
          title="Stop taking direct transfers?"
          message="Buyers will no longer be shown your account details. Anyone part-way through paying you by transfer should be told first. Card and online transfer payments carry on as they are."
          confirmLabel="Turn off"
          onConfirm={off}
          onCancel={() => setConfirmOff(false)}
        />
      )}
    </div>
  );
}

function TransferForm({ dealership, current, onSaved, onCancel }) {
  const [banks, setBanks] = useState(null);         // null while loading, [] when the bank list is not available
  const [bankCode, setBankCode] = useState(current?.bankCode || '');
  const [bankName, setBankName] = useState(current?.bankName || '');
  const [number, setNumber] = useState(current?.accountNumber || '');
  const [name, setName] = useState(current?.verified ? '' : current?.accountName || '');
  const [checked, setChecked] = useState('');       // the name the bank gave back
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let gone = false;
    listPayoutBanks()
      .then((b) => { if (!gone) setBanks([...b].sort((x, y) => x.name.localeCompare(y.name))); })
      .catch(() => { if (!gone) setBanks([]); });
    return () => { gone = true; };
  }, []);

  // A different bank or number means the checked name no longer belongs to it.
  useEffect(() => { setChecked(''); }, [bankCode, number]);

  const canCheck = banks?.length > 0;
  const check = async () => {
    if (!bankCode) { toast('Pick the bank', 'error'); return; }
    setBusy(true);
    try { setChecked(await resolvePayoutAccount({ bankCode, accountNumber: number })); }
    catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    try {
      onSaved(await saveTransferAccount({
        dealershipId: dealership.id, bankCode: canCheck ? bankCode : '', bankName,
        accountNumber: number, accountName: canCheck ? checked : name, enabled: true,
      }));
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  if (banks === null) return <div style={{ padding: 24, display: 'grid', placeItems: 'center' }}><Spinner /></div>;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div className="field">
          <label className="label" htmlFor="tx-bank">Bank</label>
          {canCheck ? (
            <select id="tx-bank" className="input" value={bankCode} onChange={(e) => setBankCode(e.target.value)} disabled={busy}>
              <option value="">Choose…</option>
              {banks.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
            </select>
          ) : (
            <input id="tx-bank" className="input" placeholder="Guaranty Trust Bank" value={bankName}
              onChange={(e) => setBankName(e.target.value)} disabled={busy} />
          )}
        </div>
        <div className="field">
          <label className="label" htmlFor="tx-number">Account number</label>
          <input id="tx-number" className="input mono" inputMode="numeric" maxLength={20} placeholder="0123456789"
            value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 20))} disabled={busy} />
        </div>
        {!canCheck && (
          <div className="field">
            <label className="label" htmlFor="tx-name">Name on the account</label>
            <input id="tx-name" className="input" placeholder={dealership.name.toUpperCase()} value={name}
              onChange={(e) => setName(e.target.value)} disabled={busy} />
          </div>
        )}
      </div>

      {canCheck && checked ? (
        <div className="notice quiet" style={{ margin: 0, display: 'flex' }}>
          <ICheck />
          <span>The bank says this account is in the name of <strong>{checked}</strong>. Is that your business?</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>
            {busy ? <Spinner size={13} /> : 'Yes, show buyers this account'}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canCheck ? (
            <button type="button" className="btn btn-primary" onClick={check} disabled={busy || !bankCode || number.length < 10}>
              {busy ? <Spinner size={14} /> : 'Check the account'}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy || !bankName.trim() || number.length < 6 || !name.trim()}>
              {busy ? <Spinner size={14} /> : 'Save these details'}
            </button>
          )}
          {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>}
        </div>
      )}

      <p className="hint">
        {canCheck
          ? 'We check the number with the bank, and buyers are shown the name the bank gives back.'
          : 'The platform cannot check account names with the bank yet, so buyers are told to confirm the name in their banking app before they send.'}
        {' '}Use an account in your business’s name. {LIVE ? '' : 'Demo mode: no real bank is checked.'}
      </p>
    </div>
  );
}
