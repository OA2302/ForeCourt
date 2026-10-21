import { useState, useEffect, useCallback } from 'react';
import BrandMark from '../components/BrandMark';
import { brand } from '../lib/brand';
import { completeAuthCallback, updatePassword, resendConfirmation } from '../backend';
import { Loading, Spinner, toast } from '../components/Ui';
import { ICheck, IArrow } from '../components/Icons';
import { navigate, Link } from '../lib/router';
import { hostSlug } from '../lib/site';

/**
 * Where every emailed link lands: confirm-your-address, password resets, and
 * the failures — an expired link, a link opened twice. Previously these went to
 * the marketing page, which looked exactly like nothing had happened.
 *
 * On success the storefront is already waiting: claim_membership() turns the
 * details captured at signup into a real tenant the moment there is a session.
 */
export default function AuthCallback() {
  const recovery = new URLSearchParams(window.location.search).get('intent') === 'recovery'
    || window.location.hash.includes('type=recovery');

  const [state, setState] = useState('working');     // working | password | failed | done
  const [error, setError] = useState('');
  const [session, setSession] = useState(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const land = useCallback((s) => {
    if (s?.role === 'platform') { navigate('/platform'); }
    else if (s?.role === 'dealer' || s?.role === 'manager') { navigate('/dashboard/overview'); }
    else {
      // A shopper who signed in by clicking the emailed link goes back to the
      // storefront they were on, rather than being dropped on the home page.
      let back = null;
      try {
        back = localStorage.getItem('forecourt.returnTo');
        localStorage.removeItem('forecourt.returnTo');
      } catch { /* private mode */ }
      // On a storefront's own subdomain every page is that storefront's.
      const store = back && (back.startsWith('/d/') || (hostSlug() && back.startsWith('/') && !back.startsWith('//')));
      navigate(store ? back : '/account');
    }
    window.dispatchEvent(new Event('forecourt:session'));
  }, []);

  useEffect(() => {
    document.title = `Signing you in · ${brand()}`;
    let done = false;
    (async () => {
      try {
        const s = await completeAuthCallback();
        if (done) return;
        setSession(s);
        if (recovery) { setState('password'); return; }
        if (!s) { setError('That link has been used already, or it expired. Sign in and we will sort it out.'); setState('failed'); return; }
        setState('done');
        toast(s.role === 'dealer' ? 'Your storefront is ready' : 'Signed in', 'success');
        setTimeout(() => land(s), 900);
      } catch (err) {
        if (done) return;
        setError(err.message);
        setState('failed');
      }
    })();
    return () => { done = true; };
  }, [recovery, land]);

  const savePassword = async () => {
    if (password.length < 8) { setError('At least 8 characters.'); return; }
    if (password !== confirm) { setError('Those two do not match.'); return; }
    setBusy(true);
    try {
      const s = await updatePassword(password);
      toast('Password updated', 'success');
      land(s);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email.trim()) { setError('Which address should we send it to?'); return; }
    setBusy(true);
    try {
      await resendConfirmation(email.trim());
      toast('New link sent, check your inbox', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(false);
  };

  return (
    <div className="auth-page">
      <Link to="/" className="mk-logo" style={{ marginBottom: 26 }}>
        <BrandMark size={25} />{brand()}
      </Link>

      <div className="auth-card">
        {state === 'working' && <Loading label="Confirming your link…" />}

        {state === 'done' && (
          <div style={{ textAlign: 'center' }}>
            <div className="auth-tick"><ICheck width={26} height={26} /></div>
            <h1 className="auth-h">You are in</h1>
            <p className="auth-p">
              {session?.role === 'dealer'
                ? 'Your storefront is live. Taking you to the dashboard…'
                : session?.role === 'customer'
                  ? 'Taking you back to where you left off…'
                  : 'Taking you through…'}
            </p>
            <button className="btn btn-primary" onClick={() => land(session)}>Continue<IArrow /></button>
          </div>
        )}

        {state === 'password' && (
          <>
            <h1 className="auth-h">Choose a new password</h1>
            <p className="auth-p">Then we will take you straight to your dashboard.</p>
            <div className="field">
              <label className="label">New password</label>
              <input className="input" type="password" value={password} autoComplete="new-password"
                onChange={(e) => setPassword(e.target.value)} disabled={busy} autoFocus />
            </div>
            <div className="field">
              <label className="label">Confirm it</label>
              <input className="input" type="password" value={confirm} autoComplete="new-password"
                onChange={(e) => setConfirm(e.target.value)} disabled={busy} />
            </div>
            {error && <span className="err">{error}</span>}
            <button className="btn btn-primary btn-block" style={{ marginTop: 14 }} onClick={savePassword} disabled={busy}>
              {busy ? <><Spinner size={14} />Saving…</> : 'Save password'}
            </button>
          </>
        )}

        {state === 'failed' && (
          <>
            <h1 className="auth-h">That link did not work</h1>
            <p className="auth-p">{error}</p>
            <div className="field" style={{ marginTop: 8 }}>
              <label className="label">Send a fresh confirmation link</label>
              <input className="input" type="email" value={email} placeholder="you@yourdealership.com"
                onChange={(e) => setEmail(e.target.value)} disabled={busy} />
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button className="btn btn-primary grow" onClick={resend} disabled={busy}>
                {busy ? <Spinner size={14} /> : 'Send it again'}
              </button>
              <button className="btn btn-ghost" onClick={() => navigate('/')}>Home</button>
            </div>
          </>
        )}
      </div>

      <p className="auth-foot">
        Landed here by mistake? <Link to="/">Back to {brand()}</Link>
      </p>
    </div>
  );
}
