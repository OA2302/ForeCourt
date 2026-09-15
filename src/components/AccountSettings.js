import { useState } from 'react';
import { updatePassword } from '../backend';
import { Spinner, toast } from './Ui';

/**
 * The one thing every signed-in account needs and none of them had a way to
 * do voluntarily: change your password without going through a reset email.
 * Works the same for a customer on /account and a dealer in their dashboard —
 * both are just a Supabase session, so the same updateUser() call covers it.
 */
export default function AccountSettings({ session }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});

  const submit = async (e) => {
    e.preventDefault();
    const e2 = {};
    if (password.length < 8) e2.password = 'At least 8 characters';
    if (password !== confirm) e2.confirm = 'Those two do not match';
    setErrors(e2);
    if (Object.keys(e2).length) return;

    setBusy(true);
    try {
      await updatePassword(password);
      toast('Password updated', 'success');
      setPassword('');
      setConfirm('');
    } catch (err) {
      setErrors({ form: err.message });
    }
    setBusy(false);
  };

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Account settings</div>
          <div className="sec-s">
            {session?.email ? <>Signed in as <strong className="mono">{session.email}</strong>.</> : 'Your login.'}
          </div>
        </div>
      </div>

      <div className="sec-bd">
        <form onSubmit={submit}>
          <div className="fgrid">
            <div className="field">
              <label className="label">New password</label>
              <input
                className={`input${errors.password ? ' bad' : ''}`} type="password" value={password}
                autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} disabled={busy}
              />
              {errors.password ? <span className="err">{errors.password}</span>
                : <span className="hint">At least 8 characters.</span>}
            </div>

            <div className="field">
              <label className="label">Confirm new password</label>
              <input
                className={`input${errors.confirm ? ' bad' : ''}`} type="password" value={confirm}
                autoComplete="new-password" onChange={(e) => setConfirm(e.target.value)} disabled={busy}
              />
              {errors.confirm && <span className="err">{errors.confirm}</span>}
            </div>
          </div>

          {errors.form && <span className="err" style={{ display: 'block', marginTop: 10 }}>{errors.form}</span>}

          <div className="form-acts">
            <button className="btn btn-primary" type="submit" disabled={busy}>
              {busy ? <><Spinner size={14} />Saving…</> : 'Change password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
