import { useState } from 'react';
import { signInAsDealer, signInAsPlatform, LIVE } from '../backend';
import { Modal, Spinner, toast } from '../components/Ui';
import { IKey, IArrow } from '../components/Icons';
import { navigate } from '../lib/router';
import { tint } from '../lib/format';

/**
 * Demo mode has no passwords — signing in means choosing whose dashboard to
 * stand in. With Supabase configured this is replaced by real email auth.
 */
export default function DemoSignIn({ stores, onClose }) {
  const [busy, setBusy] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const enter = async (id) => {
    setBusy(id);
    try {
      if (id === 'platform') await signInAsPlatform();
      else await signInAsDealer(id);
      window.dispatchEvent(new Event('forecourt:session'));
      onClose();
      navigate(id === 'platform' ? '/platform' : '/dashboard/overview');
    } catch (err) {
      toast(err.message, 'error');
      setBusy(null);
    }
  };

  if (LIVE) {
    return (
      <Modal title="Sign in" subtitle="Use the email and password for your dealership account." onClose={onClose}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Email</label>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </div>
          <div className="field">
            <label className="label">Password</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-block" onClick={() => toast('Wire this to supabaseAdapter.signIn()', 'info')}>
            Sign in
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Pick a dashboard"
      subtitle="Demo mode has no passwords — choose whose console you want to stand in."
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
            <span
              className="store-card-mark"
              style={{ width: 34, height: 34, fontSize: 16, background: tint(d.accent, 0.12), color: d.accent }}
            >
              {d.logo}
            </span>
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
            {busy === 'platform' ? <Spinner size={14} /> : <IKey />}Forecourt staff console
          </button>
        </div>
      </div>
    </Modal>
  );
}
