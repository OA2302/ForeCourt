import { useState } from 'react';
import { createDealership, slugAvailable, signInAsDealer, LIVE } from '../backend';
import { Modal, Spinner, toast } from '../components/Ui';
import { slugify, tint, inkOn } from '../lib/format';
import { navigate } from '../lib/router';

const COLORS = ['#2451d6', '#0f8a5f', '#b4472c', '#6d28d9', '#0d9488', '#be185d'];
const LOGOS = ['🚘', '🏁', '🌿', '⚡', '🔧', '🏆'];

/** Two steps: who you are, then what you sell. Lands you in the dashboard. */
export default function SignupModal({ plan = 'starter', onClose }) {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    name: '', slug: '', city: '', email: '',
    logo: '🚘', accent: '#2451d6',
    modes: { sale: true, rent: false },
  });

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const setName = (value) => {
    setForm((f) => ({
      ...f,
      name: value,
      // Keep the address in step with the name until the user edits it themselves.
      slug: f.slugTouched ? f.slug : slugify(value),
    }));
  };

  const next = async () => {
    const e = {};
    if (!form.name.trim()) e.name = 'What is your dealership called?';
    if (!form.slug.trim()) e.slug = 'Pick a web address';
    if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) e.email = 'That email looks off';
    if (!e.slug) {
      setBusy(true);
      const free = await slugAvailable(form.slug);
      setBusy(false);
      if (!free) e.slug = 'Taken — try another';
    }
    setErrors(e);
    if (!Object.keys(e).length) setStep(2);
  };

  const finish = async () => {
    if (!form.modes.sale && !form.modes.rent) {
      setErrors({ modes: 'Pick at least one' });
      return;
    }
    setBusy(true);
    try {
      const d = await createDealership({
        name: form.name.trim(),
        slug: form.slug,
        city: form.city.trim(),
        email: form.email.trim(),
        phone: '',
        tagline: form.modes.rent && !form.modes.sale
          ? 'Quality vehicles, rented by the day.'
          : 'Quality vehicles, honest prices.',
        logo: form.logo,
        accent: form.accent,
        modes: form.modes,
        plan,
      });
      if (!LIVE) await signInAsDealer(d.id, `${d.name} admin`);
      toast(`${d.name} is live`, 'success');
      onClose();
      navigate('/dashboard/inventory');
      // A hard reload is not needed — App re-reads the session on navigation.
      window.dispatchEvent(new Event('forecourt:session'));
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  };

  const preview = {
    '--accent': form.accent,
    '--accent-soft': tint(form.accent, 0.09),
    '--accent-line': tint(form.accent, 0.26),
    '--accent-ink': inkOn(form.accent),
  };

  return (
    <Modal
      title={step === 1 ? 'Open your storefront' : 'What do you do?'}
      subtitle={step === 1 ? 'Two steps. No card, no contract.' : 'You can change any of this later.'}
      onClose={onClose}
      footer={
        step === 1 ? (
          <>
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn btn-primary grow" onClick={next} disabled={busy}>
              {busy ? <Spinner size={14} /> : 'Continue'}
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost" onClick={() => setStep(1)} disabled={busy}>Back</button>
            <button className="btn btn-primary grow" onClick={finish} disabled={busy}>
              {busy ? <><Spinner size={14} />Creating…</> : 'Create my storefront'}
            </button>
          </>
        )
      }
    >
      {step === 1 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Dealership name *</label>
            <input className={`input${errors.name ? ' bad' : ''}`} value={form.name}
              onChange={(e) => setName(e.target.value)} placeholder="Northgate Motors" autoFocus disabled={busy} />
            {errors.name && <span className="err">{errors.name}</span>}
          </div>

          <div className="field">
            <label className="label">Your web address *</label>
            <div className="url-row">
              <span className="url-prefix">/d/</span>
              <input className={`input${errors.slug ? ' bad' : ''}`} value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value), slugTouched: true }))}
                placeholder="northgate-motors" disabled={busy} />
            </div>
            {errors.slug ? <span className="err">{errors.slug}</span>
              : <span className="hint">Customers will find you at /d/{form.slug || '…'}</span>}
          </div>

          <div className="field">
            <label className="label">Where are you?</label>
            <input className="input" value={form.city} onChange={(e) => set('city', e.target.value)}
              placeholder="Leeds, UK" disabled={busy} />
          </div>

          <div className="field">
            <label className="label">Contact email</label>
            <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={form.email}
              onChange={(e) => set('email', e.target.value)} placeholder="sales@yourdealership.com" disabled={busy} />
            {errors.email && <span className="err">{errors.email}</span>}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="field">
            <label className="label">Your business</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label className="check">
                <input type="checkbox" checked={form.modes.sale}
                  onChange={(e) => set('modes', { ...form.modes, sale: e.target.checked })} disabled={busy} />
                <span><strong>I sell vehicles</strong><br /><span className="hint">Listings get a price and a Buy button.</span></span>
              </label>
              <label className="check">
                <input type="checkbox" checked={form.modes.rent}
                  onChange={(e) => set('modes', { ...form.modes, rent: e.target.checked })} disabled={busy} />
                <span><strong>I rent vehicles</strong><br /><span className="hint">Listings get a daily rate and a date picker.</span></span>
              </label>
              {errors.modes && <span className="err">{errors.modes}</span>}
            </div>
          </div>

          <div className="field">
            <label className="label">Pick a colour</label>
            <div className="swatches">
              {COLORS.map((c) => (
                <button key={c} type="button" className={`swatch${form.accent === c ? ' on' : ''}`}
                  style={{ background: c }} onClick={() => set('accent', c)} aria-label={c} />
              ))}
            </div>
          </div>

          <div className="field">
            <label className="label">Pick a mark</label>
            <div className="swatches">
              {LOGOS.map((l) => (
                <button key={l} type="button" className={`swatch${form.logo === l ? ' on' : ''}`}
                  style={{ background: 'var(--surface-2)', fontSize: 17, display: 'grid', placeItems: 'center' }}
                  onClick={() => set('logo', l)} aria-label={l}>{l}</button>
              ))}
            </div>
          </div>

          <div className="preview" style={preview}>
            <div className="preview-bar">
              <div className="store-logo" style={{ width: 30, height: 30, fontSize: 15 }}>{form.logo}</div>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 680 }}>{form.name}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{form.city || 'Your city'}</div>
              </div>
              <span className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}>
                {form.modes.rent && !form.modes.sale ? 'Reserve' : 'Buy now'}
              </span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
