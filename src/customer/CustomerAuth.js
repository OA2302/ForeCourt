import { useState } from 'react';
import { brand } from '../lib/brand';
import { signIn, signUp, resetPassword } from '../backend';
import { Spinner, toast } from '../components/Ui';
import { IArrow, IInbox } from '../components/Icons';

const RETURN_KEY = 'forecourt.returnTo';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Wherever a confirm or reset link is about to be emailed, remember the page
 *  the shopper was on so /auth/callback can send them back to the car they
 *  were looking at instead of dropping them on the home page. */
const rememberReturn = () => {
  try { localStorage.setItem(RETURN_KEY, window.location.pathname); } catch { /* private mode */ }
};

/**
 * Shopper sign-in and sign-up — a normal email and password, same as staff use.
 *
 * One Forecourt account works everywhere, so this renders inline rather than
 * as its own page: the checkout folds it in as a step, the storefront nav pops
 * it in a modal, and the account page uses it directly when nobody is signed in.
 *
 * A password means a real signup can require email confirmation depending on
 * the project's settings — that state is handled here too, the same way a
 * dealer's own signup handles it.
 */
export default function CustomerAuth({ dealership, defaultEmail = '', onDone, onCancel }) {
  const [mode, setMode] = useState('signin');   // signin | signup | forgot | sent
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const set = (setter) => (e) => setter(e.target.value);

  const doSignIn = async () => {
    const e = {};
    if (!EMAIL_RE.test(email.trim())) e.email = 'A valid email, please';
    if (!password) e.password = 'Enter your password';
    setErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    try {
      const session = await signIn(email.trim(), password);
      window.dispatchEvent(new Event('forecourt:session'));
      onDone?.(session);
    } catch (err) {
      // Supabase says "Invalid login credentials" for a wrong password and for
      // an unconfirmed account alike; point at both possibilities.
      setErrors({ form: /invalid login/i.test(err.message)
        ? 'That email and password do not match. If you just signed up, confirm your email first.'
        : err.message });
      setBusy(false);
    }
  };

  const doSignUp = async () => {
    const e = {};
    if (!EMAIL_RE.test(email.trim())) e.email = 'A valid email, please';
    if (password.length < 8) e.password = 'At least 8 characters';
    if (password !== confirm) e.confirm = 'Those two do not match';
    setErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    try {
      rememberReturn();
      const out = await signUp({
        email: email.trim(), password, fullName: fullName.trim(),
        signedUpAt: dealership ? { slug: dealership.slug, name: dealership.name } : null,
      });
      if (out.confirmationRequired) { setMode('sent'); setBusy(false); return; }
      window.dispatchEvent(new Event('forecourt:session'));
      onDone?.(out.session);
    } catch (err) {
      setErrors({ form: err.message });
      setBusy(false);
    }
  };

  const doForgot = async () => {
    if (!EMAIL_RE.test(email.trim())) { setErrors({ email: 'A valid email, please' }); return; }
    setErrors({});
    setBusy(true);
    try {
      rememberReturn();
      await resetPassword(email.trim());
      toast('Check your inbox for a reset link', 'success');
      setMode('signin');
    } catch (err) {
      setErrors({ form: err.message });
    }
    setBusy(false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'signin') doSignIn();
    else if (mode === 'signup') doSignUp();
    else if (mode === 'forgot') doForgot();
  };

  // ── Waiting on a confirmation email ─────────────────────────
  if (mode === 'sent') {
    return (
      <div className="identify">
        <div className="identify-sent">
          <IInbox />
          <span>
            We sent a confirmation link to <strong>{email.trim()}</strong>. Open it, and you will
            be signed in{dealership ? ` to ${dealership.name}` : ''} right where you left off.
          </span>
        </div>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => setMode('signin')} disabled={busy}>
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <form className="identify" onSubmit={submit}>
      {mode !== 'forgot' && (
        <div className="identify-tabs">
          <button type="button" className={`identify-tab${mode === 'signin' ? ' on' : ''}`}
            onClick={() => { setMode('signin'); setErrors({}); }} disabled={busy}>
            Sign in
          </button>
          <button type="button" className={`identify-tab${mode === 'signup' ? ' on' : ''}`}
            onClick={() => { setMode('signup'); setErrors({}); }} disabled={busy}>
            Create account
          </button>
        </div>
      )}

      {mode === 'forgot' ? (
        <p className="identify-why">Tell us the email on your account and we will send a reset link.</p>
      ) : (
        <p className="identify-why">
          {dealership
            ? `One account works everywhere on ${brand()}, including ${dealership.name}.`
            : `One account, the same password everywhere on ${brand()}.`}
        </p>
      )}

      {mode === 'signup' && (
        <div className="field">
          <label className="label">Name</label>
          <input className="input" value={fullName} onChange={set(setFullName)}
            placeholder="Alex Moreau" disabled={busy} autoComplete="name" />
        </div>
      )}

      <div className="field">
        <label className="label">Email</label>
        <input
          className={`input${errors.email ? ' bad' : ''}`} type="email" autoComplete="email" autoFocus
          placeholder="you@example.com" value={email} disabled={busy}
          onChange={set(setEmail)}
        />
        {errors.email && <span className="err">{errors.email}</span>}
      </div>

      {mode !== 'forgot' && (
        <div className="field">
          <label className="label">Password</label>
          <input
            className={`input${errors.password ? ' bad' : ''}`} type="password" value={password}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            onChange={set(setPassword)} disabled={busy}
          />
          {errors.password ? <span className="err">{errors.password}</span>
            : mode === 'signup' ? <span className="hint">At least 8 characters.</span> : null}
        </div>
      )}

      {mode === 'signup' && (
        <div className="field">
          <label className="label">Confirm password</label>
          <input
            className={`input${errors.confirm ? ' bad' : ''}`} type="password" value={confirm}
            autoComplete="new-password" onChange={set(setConfirm)} disabled={busy}
          />
          {errors.confirm && <span className="err">{errors.confirm}</span>}
        </div>
      )}

      {errors.form && <span className="err">{errors.form}</span>}

      <div style={{ display: 'flex', gap: 8 }}>
        {mode === 'forgot' ? (
          <button type="button" className="btn btn-ghost" onClick={() => { setMode('signin'); setErrors({}); }} disabled={busy}>
            Back
          </button>
        ) : onCancel ? (
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>Back</button>
        ) : null}
        <button className="btn btn-primary grow" type="submit" disabled={busy}>
          {busy ? <><Spinner size={14} />{mode === 'signup' ? 'Creating…' : 'Signing in…'}</>
            : mode === 'forgot' ? <>Send reset link<IArrow /></>
            : mode === 'signup' ? <>Create account<IArrow /></>
            : <>Sign in<IArrow /></>}
        </button>
      </div>

      {mode === 'signin' && (
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => { setMode('forgot'); setErrors({}); }} disabled={busy}>
          Forgot your password?
        </button>
      )}
    </form>
  );
}
