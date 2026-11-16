import { useState, useEffect, useCallback } from 'react';
import { listPlatformKeys, savePlatformKeys, clearPlatformKeys, LIVE } from '../backend';
import { brand } from '../lib/brand';
import { toast, Spinner, Confirm } from '../components/Ui';
import { IShield, IKey } from '../components/Icons';
import { keyProblem, publicKeyProblem, needsWebhookSecret, PROVIDER_NAMES } from '../lib/payouts';
import { date } from '../lib/format';

const WHERE = {
  paystack: { key: 'Paystack → Settings → API Keys & Webhooks', mark: '💳' },
  flutterwave: { key: 'Flutterwave → Settings → API', mark: '🌊' },
};

const HOOK = {
  flutterwave: { label: 'Secret hash', placeholder: 'Anything you like, kept secret', where: 'Flutterwave → Settings → Webhooks, the “Secret hash” box' },
};

/**
 * The platform's own provider keys — the ones that collect plan subscriptions
 * and anything for a dealership that hasn't set up its own account.
 *
 * These used to live only in the edge function's environment, which meant
 * changing one was a trip to the Supabase dashboard and a redeploy. They go
 * through the same vault a dealership's keys do: checked with the provider
 * first, sealed, and never readable again — this page only ever learns the
 * last four characters.
 *
 * A key set here wins over the matching environment variable, and the page
 * says which one is doing the work, so a variable set at deploy time is never
 * invisible just because the box looks empty.
 */
export default function PlatformKeys({ provider: collectingThrough }) {
  const [keys, setKeys] = useState(null);
  const [editing, setEditing] = useState(null);     // provider id | null
  const [confirmClear, setConfirmClear] = useState(null);

  const load = useCallback(async () => {
    try { setKeys(await listPlatformKeys()); }
    catch (err) { setKeys([]); toast(err.message, 'error'); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const clear = async () => {
    try {
      setKeys(await clearPlatformKeys(confirmClear));
      toast(`${PROVIDER_NAMES[confirmClear]} key removed`, 'info');
    } catch (err) { toast(err.message, 'error'); }
    setConfirmClear(null);
  };

  if (keys === null) return <div style={{ padding: 24, display: 'grid', placeItems: 'center' }}><Spinner /></div>;

  return (
    <>
      <div className="label" style={{ marginTop: 22, marginBottom: 8 }}>{brand()}’s own keys</div>
      <p className="hint" style={{ marginTop: -4, marginBottom: 12 }}>
        What collects plan subscriptions, and payments for any dealership that hasn’t connected its own account.
        Paste a key here and it takes over from whatever is set on the function.
      </p>

      <div className="key-list">
        {keys.map((k) => (
          <div className={`key-row${k.source ? ' on' : ''}`} key={k.provider}>
            <span className="provider-mark">{WHERE[k.provider].mark}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 650, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {PROVIDER_NAMES[k.provider]}
                {collectingThrough === k.provider && <span className="pill pill-accent">collecting</span>}
                {k.live === false && <span className="pill pill-amber">test key</span>}
              </div>
              <div className="hint">
                {!k.source && 'Not set up.'}
                {k.source === 'env' && <>Set on the payments function · key ····{k.hint}</>}
                {k.source === 'console' && <>Set here · key ····{k.hint}{k.updatedAt ? ` · ${date(k.updatedAt)}` : ''}</>}
                {k.source && needsWebhookSecret(k.provider) && !k.hasWebhook && (
                  <span style={{ color: 'var(--amber)' }}> · no webhook secret, so payments won’t settle on their own</span>
                )}
                {k.source && k.provider === 'flutterwave' && (
                  k.hasPublicKey
                    ? <> · cards open in a popup on the page</>
                    : <span style={{ color: 'var(--amber)' }}> · no public key, so cards go to Flutterwave’s own page</span>
                )}
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm"
              onClick={() => setEditing(editing === k.provider ? null : k.provider)}>
              {k.source === 'console' ? 'Replace' : k.source === 'env' ? 'Set here instead' : 'Add key'}
            </button>
            {k.source === 'console' && (
              <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmClear(k.provider)}>
                Remove
              </button>
            )}
          </div>
        ))}
      </div>

      {editing && (
        <KeyForm
          provider={editing}
          onCancel={() => setEditing(null)}
          onSaved={(rows) => { setKeys(rows); setEditing(null); toast(`${PROVIDER_NAMES[editing]} connected`, 'success'); }}
        />
      )}

      <p className="hint" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 12 }}>
        <IShield />
        <span>
          A key is checked with the provider before it is kept, then locked away where no browser can read it,
          never shown again, not even here. Only its last four characters stay in view.
          {!LIVE && ' Demo mode has no provider to check against, so nothing real is stored.'}
        </span>
      </p>

      {confirmClear && (
        <Confirm
          title={`Remove the ${PROVIDER_NAMES[confirmClear]} key?`}
          message={
            <>
              {collectingThrough === confirmClear
                ? <><strong>This is the account currently collecting.</strong> Every checkout will fail the moment it is gone, unless the payments function still has a {PROVIDER_NAMES[confirmClear]} key set on it as a fallback. </>
                : <>Nothing is collecting through {PROVIDER_NAMES[confirmClear]} right now, so this is safe. </>}
              Dealerships using their own {PROVIDER_NAMES[confirmClear]} keys are unaffected. Those are theirs, not this one.
            </>
          }
          confirmLabel="Remove it"
          onConfirm={clear}
          onCancel={() => setConfirmClear(null)}
        />
      )}
    </>
  );
}

function KeyForm({ provider, onSaved, onCancel }) {
  const [secretKey, setSecretKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [publicKey, setPublicKey] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const problem = keyProblem(provider, secretKey, webhookSecret) || publicKeyProblem(provider, publicKey, secretKey);
    if (problem) { toast(problem, 'error'); return; }
    setBusy(true);
    try {
      const rows = await savePlatformKeys({ provider, secretKey: secretKey.trim(), webhookSecret: webhookSecret.trim(), publicKey: publicKey.trim() });
      // Gone from this page the moment it is accepted.
      setSecretKey(''); setWebhookSecret(''); setPublicKey('');
      onSaved(rows);
    } catch (err) { toast(err.message, 'error'); setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="key-form" autoComplete="off">
      <div className="field">
        <label className="label" htmlFor="pk-key">{PROVIDER_NAMES[provider]} secret key</label>
        <input id="pk-key" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
          placeholder={provider === 'flutterwave' ? 'FLWSECK-…' : 'sk_live_…'}
          value={secretKey} onChange={(e) => setSecretKey(e.target.value)} disabled={busy} />
        <span className="hint">From {WHERE[provider].key}. The secret one, not the public one.</span>
      </div>

      {needsWebhookSecret(provider) && (
        <div className="field">
          <label className="label" htmlFor="pk-hook">{HOOK[provider].label}</label>
          <input id="pk-hook" className="input mono" type="password" autoComplete="new-password" spellCheck={false}
            placeholder={HOOK[provider].placeholder} value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)} disabled={busy} />
          <span className="hint">From {HOOK[provider].where}. Without it a payment never settles by itself.</span>
        </div>
      )}

      {provider === 'flutterwave' && (
        <div className="field">
          <label className="label" htmlFor="pk-pub">Public key (optional)</label>
          <input id="pk-pub" className="input mono" autoComplete="off" spellCheck={false}
            placeholder="FLWPUBK-…" value={publicKey} onChange={(e) => setPublicKey(e.target.value)} disabled={busy} />
          <span className="hint">
            From {WHERE[provider].key}. With it, buyers pay by card in a Flutterwave window over the page instead of
            being sent to Flutterwave’s site. It’s meant to be public, so it isn’t locked away like the secret key.
          </span>
        </div>
      )}

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" className="btn btn-primary" disabled={busy || !secretKey.trim()}>
          {busy ? <Spinner size={14} /> : <><IKey />Check and save</>}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
