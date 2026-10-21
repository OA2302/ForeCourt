import { useState, useEffect } from 'react';
import { brand } from '../lib/brand';
import { signUp, signIn, signOut, signInAsManager, LIVE } from '../backend';
import { navigate, Link } from '../lib/router';
import { Spinner, toast } from '../components/Ui';
import { IArrow, IMail } from '../components/Icons';
import BrandMark from '../components/BrandMark';

/**
 * /manage: where an account manager gets in. The console assigns an email to
 * a dealership; the person creates an account with that email here (or signs
 * in, if they have one), confirms it, and lands in that dealership's
 * dashboard. An account made here has no access to anything until it has
 * been assigned and its email confirmed, so the page can be open to anyone.
 */
export default function ManagerJoin({ session, onSession }) {
  const [mode, setMode] = useState('create');   // create | signin
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');

  useEffect(() => { document.title = `Account managers · ${brand()}`; }, []);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const after = (s) => {
    window.dispatchEvent(new Event('forecourt:session'));
    if (s?.role === 'manager') navigate('/dashboard/overview');
    else onSession?.();
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!f.email.trim() || !f.password) { setError('Your email and a password, please.'); return; }
    if (mode === 'create' && f.password.length < 8) { setError('Use at least 8 characters for the password.'); return; }
    setBusy(true);
    try {
      if (mode === 'create') {
        const r = await signUp({ email: f.email.trim(), password: f.password, fullName: f.name.trim() });
        if (r.confirmationRequired) { setSent(f.email.trim()); setBusy(false); return; }
        after(r.session);
      } else {
        after(await signIn(f.email.trim(), f.password));
      }
    } catch (err) {
      setError(/invalid login/i.test(err.message)
        ? 'That email and password don\'t match. If you have just signed up, confirm your email first.'
        : err.message);
    }
    setBusy(false);
  };

  const demoIn = async () => {
    setBusy(true);
    try { after(await signInAsManager()); } catch (err) { toast(err.message, 'error'); setBusy(false); }
  };

  let body;
  if (session && session.role === 'manager') {
    body = (
      <>
        <h1 className="auth-h">You're signed in</h1>
        <p className="auth-p">As {session.email}, looking after {session.manages?.length || 0} dealership{session.manages?.length === 1 ? '' : 's'}.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/dashboard/overview')}>Open the dashboard<IArrow /></button>
      </>
    );
  } else if (session) {
    body = (
      <>
        <h1 className="auth-h">Not assigned yet</h1>
        <p className="auth-p">
          You're signed in as {session.email}, but no dealership has been put in your care at that address yet.
          Ask {brand()} to add it, then come back here and sign in again.
        </p>
        <button type="button" className="btn btn-ghost btn-block"
          onClick={async () => { await signOut(); window.dispatchEvent(new Event('forecourt:session')); }}>
          Sign out
        </button>
      </>
    );
  } else if (sent) {
    body = (
      <>
        <div className="auth-tick"><IMail width={22} height={22} /></div>
        <h1 className="auth-h">Check your email</h1>
        <p className="auth-p">
          We sent a link to <strong>{sent}</strong>. Open it to confirm your address, and you'll land in the
          dashboard of the dealership you look after.
        </p>
      </>
    );
  } else if (!LIVE) {
    body = (
      <>
        <h1 className="auth-h">Account managers</h1>
        <p className="auth-p">
          The demo has no passwords. Sign in as Ada, the demo's account manager, to see what a manager sees.
        </p>
        <button type="button" className="btn btn-primary btn-block" onClick={demoIn} disabled={busy}>
          {busy ? <Spinner size={14} /> : <>Sign in as the account manager<IArrow /></>}
        </button>
      </>
    );
  } else {
    body = (
      <>
        <h1 className="auth-h">{mode === 'create' ? 'Set up your manager account' : 'Sign in'}</h1>
        <p className="auth-p">
          {mode === 'create'
            ? `Use the email ${brand()} added you with. Once you confirm it, you'll see the dealerships you look after.`
            : 'With the email you were added with.'}
        </p>
        <form onSubmit={submit} style={{ display: 'grid', gap: 12, textAlign: 'left' }}>
          {mode === 'create' && (
            <div className="field">
              <label className="label" htmlFor="mj-name">Your name</label>
              <input id="mj-name" className="input" value={f.name} onChange={set('name')} autoComplete="name" disabled={busy} />
            </div>
          )}
          <div className="field">
            <label className="label" htmlFor="mj-email">Email</label>
            <input id="mj-email" className={`input${error ? ' bad' : ''}`} type="email" value={f.email} onChange={set('email')}
              autoComplete="email" disabled={busy} />
          </div>
          <div className="field">
            <label className="label" htmlFor="mj-pw">Password</label>
            <input id="mj-pw" className={`input${error ? ' bad' : ''}`} type="password" value={f.password} onChange={set('password')}
              autoComplete={mode === 'create' ? 'new-password' : 'current-password'} disabled={busy} />
            {error && <span className="err">{error}</span>}
          </div>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? <Spinner size={14} /> : mode === 'create' ? <>Create my account<IArrow /></> : <>Sign in<IArrow /></>}
          </button>
        </form>
        <button type="button" className="btn btn-quiet btn-sm" style={{ marginTop: 10 }}
          onClick={() => { setMode(mode === 'create' ? 'signin' : 'create'); setError(''); }}>
          {mode === 'create' ? 'I already have an account' : 'I need to set up my account'}
        </button>
      </>
    );
  }

  return (
    <div className="auth-page">
      <Link to="/" className="mk-logo" style={{ marginBottom: 26 }}>
        <BrandMark size={25} />{brand()}
      </Link>
      <div className="auth-card" style={{ textAlign: 'center' }}>{body}</div>
    </div>
  );
}
