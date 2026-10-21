import { useState } from 'react';
import { brand } from '../lib/brand';
import { signIn, signInAsDealer, signInAsPlatform, signInAsManager, resetPassword, LIVE } from '../backend';
import { Modal, Spinner, toast } from '../components/Ui';
import { IKey, IArrow } from '../components/Icons';
import { navigate } from '../lib/router';
import { tint } from '../lib/format';
import Mark from '../components/Mark';

/**
 * With Supabase configured this is real email/password auth, and where you
 * land depends on who you are: platform staff get the console, a dealer gets
 * their dashboard. Demo mode has no passwords, so signing in means choosing
 * whose dashboard to stand in.
 */
export default function SignIn({ stores, onClose }) {
  const [busy, setBusy] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const enter = async (id) => {
    setBusy(id);
    try {
      if (id === 'platform') await signInAsPlatform();
      else if (id === 'manager') await signInAsManager();
      else await signInAsDealer(id);
      window.dispatchEvent(new Event('forecourt:session'));
      onClose();
      navigate(id === 'platform' ? '/platform' : '/dashboard/overview');
    } catch (err) {
      toast(err.message, 'error');
      setBusy(null);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError('Email and password, please.'); return; }
    setError('');
    setBusy('live');
    try {
      const session = await signIn(email.trim(), password);
      window.dispatchEvent(new Event('forecourt:session'));
      onClose();
      if (session?.role === 'platform') navigate('/platform');
      else if (session?.role === 'dealer' || session?.role === 'manager') navigate('/dashboard/overview');
      else { navigate('/'); toast('Signed in. Open any storefront to start browsing', 'info'); }
    } catch (err) {
      // Supabase says "Invalid login credentials" for a wrong password and for
      // an unconfirmed account alike; point at both.
      setError(/invalid login/i.test(err.message)
        ? 'That email and password do not match. If you signed up just now, confirm your email first.'
        : err.message);
      setBusy(null);
    }
  };

  const forgot = async () => {
    if (!email.trim()) { setError('Type your email first, then tap Reset.'); return; }
    try {
      await resetPassword(email.trim());
      toast('Check your inbox for a reset link', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  if (LIVE) {
    return (
      <Modal title="Sign in" subtitle={`Use the email and password for your ${brand()} account.`} onClose={onClose}>
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Email</label>
            <input className={`input${error ? ' bad' : ''}`} type="email" value={email} autoComplete="email"
              onChange={(e) => setEmail(e.target.value)} autoFocus disabled={busy} />
          </div>
          <div className="field">
            <label className="label">Password</label>
            <input className={`input${error ? ' bad' : ''}`} type="password" value={password} autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            {error && <span className="err">{error}</span>}
          </div>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? <><Spinner size={14} />Signing in…</> : <>Sign in<IArrow /></>}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={forgot} disabled={busy}>
            Forgot your password?
          </button>
        </form>
      </Modal>
    );
  }

  return (
    <Modal
      title="Pick a dashboard"
      subtitle="Demo mode has no passwords. Choose whose console you want to stand in."
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
        {stores.map((d) => (
          <button
            key={d.id}
            className="side-link"
            style={{ border: '1px solid var(--border)', padding: 12, borderRadius: 'var(--r-sm)' }}
            onClick={() => enter(d.id)}
            disabled={busy}
          >
            <Mark
              dealership={d}
              className="store-card-mark"
              style={{ width: 34, height: 34, fontSize: 16, background: tint(d.accent, 0.12), color: d.accent }}
            />
            <span style={{ textAlign: 'left', minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 650 }}>{d.name}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)' }}>
                {d.modes.sale && d.modes.rent ? 'Sales & rentals' : d.modes.rent ? 'Rentals' : 'Sales'} · {d.city}
              </span>
            </span>
            <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>
              {busy === d.id ? <Spinner size={14} /> : <IArrow />}
            </span>
          </button>
        ))}

        <div style={{ borderTop: '1px solid var(--border)', marginTop: 6, paddingTop: 12 }}>
          <button className="btn btn-ghost btn-block" onClick={() => enter('platform')} disabled={busy}>
            {busy === 'platform' ? <Spinner size={14} /> : <IKey />}{brand()} staff console
          </button>
          <button className="btn btn-quiet btn-block" style={{ marginTop: 6 }} onClick={() => enter('manager')} disabled={busy}>
            {busy === 'manager' ? <Spinner size={14} /> : null}An account manager
          </button>
        </div>
      </div>
    </Modal>
  );
}
