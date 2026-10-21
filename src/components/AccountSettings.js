import { useState } from 'react';
import { updatePassword, deleteAccount } from '../backend';
import { Spinner, Confirm, toast } from './Ui';
import { navigate } from '../lib/router';

/**
 * The one thing every signed-in account needs and none of them had a way to
 * do voluntarily: change your password without going through a reset email.
 * Works the same for a customer on /account and a dealer in their dashboard —
 * both are just a Supabase session, so the same updateUser() call covers it.
 */
export default function AccountSettings({ session, onDeleted }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);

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

  const remove = async () => {
    try {
      await deleteAccount();
      toast('Account closed', 'info');
      onDeleted ? onDeleted() : navigate('/');
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  // A dealer or platform account is attached to a storefront other people may
  // depend on — that closure needs a conversation, not a button on this page.
  const canSelfDelete = session?.role === 'customer';

  return (
    <>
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

      {/* Its own card. Closing an account for good is not a footnote under
          "change your password", and sitting in the same box made it read
          like one more setting. */}
      {canSelfDelete && (
        <div className="sec sec-danger">
          <div className="sec-hd">
            <div>
              <div className="sec-h">Close this account</div>
              <div className="sec-s">You can't sign in again once it is closed.</div>
            </div>
          </div>
          <div className="sec-bd danger-zone">
            <p className="hint">
              Your account is closed straight away and your saved cars are cleared. The rest is kept for 90
              days, in case it is needed to look into fraud or a payment dispute, then deleted. Orders you have
              already placed stay with the dealerships that took them, as their own business records.
            </p>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              Delete account
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <Confirm
          title="Close your account?"
          message="You are signed out everywhere and can't sign in again. Your saved cars are cleared now, and the rest of your account is deleted after 90 days. Past orders stay with the dealerships that took them."
          confirmLabel="Close account"
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
