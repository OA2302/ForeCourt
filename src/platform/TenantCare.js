import { useState } from 'react';
import { setAccountManager, clearAccountManager, setCustomLimits } from '../backend';
import { planFor } from '../lib/plans';
import { Modal, Confirm, Spinner, toast } from '../components/Ui';
import { ICopy } from '../components/Icons';

/**
 * Looking after one dealership: who their account manager is, and any
 * limits agreed beyond their plan. Every change says what it will do first.
 */
/** "Verde Rentals'" and "Apex Performance's". */
const owns = (name) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

export default function TenantCare({ dealership: d, manager, onClose, onSaved }) {
  const plan = planFor(d);
  const [m, setM] = useState({ email: manager?.email || '', name: manager?.name || '', phone: manager?.phone || '' });
  const [photos, setPhotos] = useState(d.customPhotoLimit ?? '');
  const [video, setVideo] = useState(Boolean(d.customVideoUploads));
  const [busy, setBusy] = useState(null);
  const [ask, setAsk] = useState(null);   // 'assign' | 'remove' | 'limits'
  const link = `${window.location.origin}/manage`;
  const who = m.name.trim() || m.email.trim();
  const changedManager = m.email.trim().toLowerCase() !== (manager?.email || '')
    || m.name.trim() !== (manager?.name || '') || m.phone.trim() !== (manager?.phone || '');
  const changedLimits = String(photos ?? '') !== String(d.customPhotoLimit ?? '') || video !== Boolean(d.customVideoUploads);

  const run = async (key, fn, said) => {
    setAsk(null);
    setBusy(key);
    try { const r = await fn(); toast(said(r), 'success'); onSaved(); }
    catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied', 'success'); } catch { /* it is on screen */ }
  };

  return (
    <Modal title={`Looking after ${d.name}`} subtitle={`${plan.name} plan`} onClose={onClose} wide>
      <div className="care">
        <section>
          <div className="care-h">Account manager</div>
          <p className="hint">
            Someone on your side, with their own sign-in, who can open {owns(d.name)} dashboard to help: cars, photos,
            storefront settings, orders and bookings. They never see the bank details, give refunds, or touch the plan
            or the team. {plan.id === 'scale' ? 'Scale includes one.' : 'Scale includes one; you can add one to any plan.'}
          </p>
          {manager && (
            <div className={`care-status${manager.linked ? ' on' : ''}`}>
              {manager.linked
                ? <>{manager.name || manager.email} has signed in and can open {d.name}.</>
                : <>Waiting for {manager.email} to create an account. Send them this link:</>}
              {!manager.linked && (
                <span className="care-link">
                  <span className="mono">{link}</span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={copy}><ICopy width={14} height={14} />Copy</button>
                </span>
              )}
            </div>
          )}
          <div className="care-grid">
            <div className="field">
              <label className="label" htmlFor="am-email">Their email *</label>
              <input id="am-email" className="input" type="email" value={m.email} placeholder="ada@forecourt.ng"
                onChange={(e) => setM({ ...m, email: e.target.value })} disabled={Boolean(busy)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="am-name">Name, as the dealer sees it</label>
              <input id="am-name" className="input" value={m.name} placeholder="Ada Obi"
                onChange={(e) => setM({ ...m, name: e.target.value })} disabled={Boolean(busy)} />
            </div>
            <div className="field">
              <label className="label" htmlFor="am-phone">Their WhatsApp</label>
              <input id="am-phone" className="input" value={m.phone} placeholder="+234 801 234 5678"
                onChange={(e) => setM({ ...m, phone: e.target.value })} disabled={Boolean(busy)} />
            </div>
          </div>
          <div className="care-acts">
            <button type="button" className="btn btn-primary btn-sm" disabled={!m.email.trim() || !changedManager || Boolean(busy)}
              onClick={() => setAsk('assign')}>
              {busy === 'assign' ? <Spinner size={14} /> : manager ? 'Save changes' : 'Assign'}
            </button>
            {manager && (
              <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(busy)} onClick={() => setAsk('remove')}>
                {busy === 'remove' ? <Spinner size={14} /> : 'Remove'}
              </button>
            )}
          </div>
        </section>

        <section>
          <div className="care-h">Custom limits</div>
          <p className="hint">Anything agreed with {d.name} beyond their plan. Leave a box empty for what the plan gives.</p>
          <div className="care-grid">
            <div className="field">
              <label className="label" htmlFor="cl-photos">Photos per car</label>
              <input id="cl-photos" className="input" type="number" min="1" max="60" value={photos}
                placeholder={`${plan.photos || 8}, the ${plan.name} plan's`}
                onChange={(e) => setPhotos(e.target.value)} disabled={Boolean(busy)} />
            </div>
            <label className="care-check">
              <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} disabled={Boolean(busy)} />
              <span>
                <strong>Video file uploads</strong>
                <span className="hint" style={{ display: 'block' }}>Even while video uploads are off for everyone else. Up to 50 MB a video.</span>
              </span>
            </label>
          </div>
          <div className="care-acts">
            <button type="button" className="btn btn-primary btn-sm" disabled={!changedLimits || Boolean(busy)} onClick={() => setAsk('limits')}>
              {busy === 'limits' ? <Spinner size={14} /> : 'Save limits'}
            </button>
          </div>
        </section>
      </div>

      {ask === 'assign' && (
        <Confirm
          title={manager && m.email.trim().toLowerCase() !== manager.email ? `Hand ${d.name} to ${who}?` : `Make ${who} ${owns(d.name)} account manager?`}
          message={
            <>
              {who} will be able to open {owns(d.name)} dashboard and edit its cars, photos and storefront, and see its
              orders, bookings and payments. Not its bank details, refunds, plan or team. {d.name} sees their name
              {m.phone.trim() ? ' and WhatsApp' : ''} under Get help.
              {manager && m.email.trim().toLowerCase() !== manager.email && <> {manager.name || manager.email} loses access straight away.</>}
              {' '}If {m.email.trim()} has no account yet, they make one at {link}.
            </>
          }
          confirmLabel={manager ? 'Save' : 'Assign'}
          onConfirm={() => run('assign', () => setAccountManager({ dealershipId: d.id, ...m }),
            (r) => (r.linked ? `${who} can open ${d.name} now` : `Saved. ${who} gets in once they sign up with ${m.email.trim()}`))}
          onCancel={() => setAsk(null)}
        />
      )}
      {ask === 'remove' && (
        <Confirm
          title={`Remove ${manager.name || manager.email}?`}
          message={<>They lose access to {owns(d.name)} dashboard straight away, and {d.name} stops seeing them under Get help. Nothing they changed is undone.</>}
          confirmLabel="Remove"
          onConfirm={() => run('remove', () => clearAccountManager(d.id), () => `${manager.name || manager.email} no longer looks after ${d.name}`)}
          onCancel={() => setAsk(null)}
        />
      )}
      {ask === 'limits' && (
        <Confirm
          title={`Save ${owns(d.name)} limits?`}
          message={
            <>
              {photos === '' ? `${d.name} goes back to the ${plan.name} plan's ${plan.photos || 8} photos per car` : `${d.name} can put up to ${photos} photos on each car (the plan gives ${plan.photos || 8})`}
              {video ? ', and can upload video files.' : ', and video files follow the platform switch.'} Cars that already have more photos keep them.
            </>
          }
          confirmLabel="Save limits"
          onConfirm={() => run('limits', () => setCustomLimits(d.id, { photos: photos === '' ? null : photos, video }), () => 'Limits saved')}
          onCancel={() => setAsk(null)}
        />
      )}
    </Modal>
  );
}
