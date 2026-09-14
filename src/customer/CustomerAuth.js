import { useState } from 'react';
import { sendLoginCode, verifyLoginCode } from '../backend';
import { Spinner, toast } from '../components/Ui';
import { IArrow, IInbox } from '../components/Icons';

const RETURN_KEY = 'forecourt.returnTo';

/**
 * Shopper sign-in: an email address, then a six-digit code — or the link in
 * the same email, whichever they reach for.
 *
 * Both work on purpose. Supabase only lets you edit the email template once
 * custom SMTP is configured, and its stock template leads with a link, so
 * insisting on a code would strand anyone whose project is still on the
 * built-in mailer. The link lands on /auth/callback, which brings them back to
 * the storefront they started from.
 *
 * No password on purpose. This runs inside the checkout, where the customer has
 * already typed their email and is one click from reserving a car — sending
 * them to their inbox to click a link would lose the car they were looking at.
 * A code keeps them on the page. It also means there is no redirect URL to
 * allow-list, so this keeps working unchanged if a dealership ever gets its own
 * domain.
 *
 * Renders inline, so the checkout can fold it in as a step rather than stacking
 * a second modal on top of itself.
 */
export default function CustomerAuth({ dealership, defaultEmail = '', onDone, onCancel }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState(defaultEmail);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [isDemo, setIsDemo] = useState(false);

  const send = async () => {
    const addr = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) { setError('A valid email, please'); return; }
    setError('');
    setBusy(true);
    try {
      // If they click the link instead of typing the code, /auth/callback needs
      // to know which storefront to put them back on.
      try { localStorage.setItem(RETURN_KEY, window.location.pathname); } catch { /* private mode */ }
      const out = await sendLoginCode(addr);
      setIsDemo(Boolean(out?.demo));
      setStep('code');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  };

  const verify = async () => {
    if (!/^\d{6}$/.test(code.trim())) { setError('Six digits from the email'); return; }
    setError('');
    setBusy(true);
    try {
      const session = await verifyLoginCode(email.trim(), code.trim());
      window.dispatchEvent(new Event('forecourt:session'));
      onDone?.(session);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (step === 'code') {
    return (
      <div className="identify">
        <div className="identify-sent">
          <IInbox />
          <span>
            Check <strong>{email.trim()}</strong>. Type the six-digit code below, or just click the
            link in the same email — either one signs you in.
            {isDemo && <> Demo mode sends no email: <strong>any six digits</strong> will do.</>}
          </span>
        </div>

        <div className="field">
          <label className="label">Your code</label>
          <input
            className={`input mono code-input${error ? ' bad' : ''}`}
            inputMode="numeric" autoComplete="one-time-code" placeholder="123456" autoFocus
            value={code} disabled={busy}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 6) verify(); }}
          />
          {error && <span className="err">{error}</span>}
        </div>

        <button className="btn btn-primary btn-block" onClick={verify} disabled={busy || code.length < 6}>
          {busy ? <><Spinner size={14} />Checking…</> : <>Continue<IArrow /></>}
        </button>

        <div className="identify-alt">
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy}
            onClick={() => { setStep('email'); setCode(''); setError(''); }}>
            Use a different email
          </button>
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy}
            onClick={async () => { await send(); toast('New code sent', 'success'); }}>
            Send it again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="identify">
      <p className="identify-why">
        {dealership
          ? `${dealership.name} keeps your order against your email, so you can check on it later.`
          : 'Sign in with your email — no password to remember.'}
      </p>

      <div className="field">
        <label className="label">Email</label>
        <input
          className={`input${error ? ' bad' : ''}`} type="email" autoComplete="email" autoFocus
          placeholder="you@example.com" value={email} disabled={busy}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
        />
        {error ? <span className="err">{error}</span>
          : <span className="hint">We will email you a code — no password to remember.</span>}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Back</button>
        )}
        <button className="btn btn-primary grow" onClick={send} disabled={busy}>
          {busy ? <><Spinner size={14} />Sending…</> : 'Send my code'}
        </button>
      </div>
    </div>
  );
}
