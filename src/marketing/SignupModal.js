import { useState } from 'react';
import { createDealership, slugAvailable, signUp, signInAsDealer, LIVE, PLANS } from '../backend';
import { planMoney, planPrice } from '../lib/planPricing';
import { Modal, Spinner, toast } from '../components/Ui';
import { slugify, tint, inkOn } from '../lib/format';
import { navigate } from '../lib/router';
import { storeLabel, addressParts } from '../lib/site';
import Mark from '../components/Mark';

const COLORS = ['#2451d6', '#0f8a5f', '#b4472c', '#6d28d9', '#0d9488', '#be185d'];
const LOGOS = ['🚘', '🏁', '🌿', '⚡', '🔧', '🏆'];

/**
 * Who you are, what you sell, and — when Supabase is live — the login that
 * will own it. The account has to exist before the tenant does: row-level
 * security refuses a dealership with no signed-in user behind it, and the
 * membership row that grants access is written alongside it in Postgres.
 *
 * A paid plan is paid for after sign-up, from Plan & billing, and the
 * storefront stays closed until it is. There is no free month.
 */
export default function SignupModal({ plan = 'free', session, onClose }) {
  // Someone already signed in (an account with no storefront yet) skips the
  // credentials step — they just need the tenant.
  const needsAccount = LIVE && !session;
  const lastStep = needsAccount ? 3 : 2;
  const paid = planPrice(plan) > 0;
  const planName = PLANS[plan]?.name || 'Free';
  // Hire is a Growth feature, and the database switches it off on smaller
  // plans whatever is sent, so the form says so instead of quietly losing it.
  const hires = Boolean(PLANS[plan]?.rentals);

  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    name: '', slug: '', city: '', email: '',
    password: '', confirm: '',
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

  const details = () => ({
    name: form.name.trim(),
    slug: form.slug,
    city: form.city.trim(),
    email: form.email.trim(),
    phone: '',
    // A plain fact about the business beats a slogan nobody wrote. Every new
    // storefront used to open with "Quality vehicles, honest prices", which
    // is what every dealer says and so tells a customer nothing.
    tagline: `Cars for ${form.modes.sale && form.modes.rent ? 'sale and hire' : form.modes.rent ? 'hire' : 'sale'}${form.city.trim() ? ` in ${form.city.trim()}` : ''}.`,
    logo: form.logo,
    accent: form.accent,
    modes: hires ? form.modes : { sale: true, rent: false },
    plan,
  });

  const next = async () => {
    const e = {};
    if (step === 1) {
      if (!form.name.trim()) e.name = 'What is your dealership called?';
      if (!form.slug.trim()) e.slug = 'Pick a web address';
      if (form.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email)) e.email = 'That email looks off';
      if (!e.slug) {
        setBusy(true);
        const free = await slugAvailable(form.slug);
        setBusy(false);
        if (!free) e.slug = 'Taken, try another';
      }
    }
    if (step === 2 && !form.modes.sale && !form.modes.rent) e.modes = 'Pick at least one';

    setErrors(e);
    if (Object.keys(e).length) return;
    setStep(step + 1);
  };

  const finish = async () => {
    const e = {};
    if (!form.modes.sale && !form.modes.rent) e.modes = 'Pick at least one';
    if (needsAccount) {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) e.email = 'We need a valid email to sign you in with';
      if (form.password.length < 8) e.password = 'At least 8 characters';
      if (form.password !== form.confirm) e.confirm = 'Those two do not match';
    }
    setErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    try {
      if (needsAccount) {
        const out = await signUp({
          email: form.email.trim(),
          password: form.password,
          fullName: `${form.name.trim()} admin`,
          dealership: details(),
        });
        if (out.confirmationRequired) {
          // The storefront details ride along in the account's metadata and
          // become a real tenant the moment they confirm and sign in.
          setSent(form.email.trim());
          setBusy(false);
          return;
        }
      } else {
        const d = await createDealership(details());
        if (!LIVE) await signInAsDealer(d.id, `${d.name} admin`);
      }
      // A paid plan goes straight to paying for it: that is what opens the storefront.
      toast(paid ? `${form.name.trim()} is set up. Pay for ${planName} to open it` : `${form.name.trim()} is live`, 'success');
      onClose();
      navigate(paid ? '/dashboard/billing' : '/dashboard/inventory');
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

  if (sent) {
    return (
      <Modal title="Confirm your email" subtitle="Check your inbox." onClose={onClose}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14, color: 'var(--ink-2)' }}>
          <p>
            We sent a confirmation link to <strong>{sent}</strong>. Open it, then sign in.
            <strong> {form.name.trim()}</strong> will be waiting at <span className="mono">{storeLabel(form.slug)}</span>.
          </p>
          <p className="hint">No email? Check spam, or sign up again with a different address.</p>
          <button className="btn btn-primary btn-block" onClick={onClose}>Got it</button>
        </div>
      </Modal>
    );
  }

  const titles = {
    1: 'Open your storefront',
    2: 'What do you do?',
    3: 'Create your login',
  };
  const subtitles = {
    1: `${needsAccount ? 'Three quick steps' : 'Two steps'}${paid
      ? `, then you pay for ${planName} (${planMoney(plan)} a month) and your storefront opens.`
      : '. Free, with no card.'}`,
    2: 'You can change any of this later.',
    3: 'This is how you will get back into your dashboard.',
  };

  return (
    <Modal
      title={titles[step]}
      subtitle={subtitles[step]}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={step === 1 ? onClose : () => setStep(step - 1)} disabled={busy}>
            {step === 1 ? 'Cancel' : 'Back'}
          </button>
          <button className="btn btn-primary grow" onClick={step === lastStep ? finish : next} disabled={busy}>
            {busy
              ? <><Spinner size={14} />{step === lastStep ? 'Creating…' : ''}</>
              : step === lastStep ? 'Create my storefront' : 'Continue'}
          </button>
        </>
      }
    >
      {step === 1 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Dealership name *</label>
            <input className={`input${errors.name ? ' bad' : ''}`} value={form.name}
              onChange={(e) => setName(e.target.value)} placeholder="Northgate Motors" autoFocus disabled={busy} />
            {errors.name && <span className="err">{errors.name}</span>}
          </div>

          <div className="field">
            <label className="label">Your web address *</label>
            <div className={`url-row${addressParts().after ? ' suffixed' : ''}`}>
              {addressParts().before && <span className="url-prefix">{addressParts().before}</span>}
              <input className={`input${errors.slug ? ' bad' : ''}`} value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value), slugTouched: true }))}
                placeholder="northgate-motors" disabled={busy} />
              {addressParts().after && <span className="url-prefix url-suffix">{addressParts().after}</span>}
            </div>
            {errors.slug ? <span className="err">{errors.slug}</span>
              : <span className="hint">Customers will find you at {storeLabel(form.slug)}</span>}
          </div>

          <div className="field">
            <label className="label">Where are you?</label>
            <input className="input" value={form.city} onChange={(e) => set('city', e.target.value)}
              placeholder="Leeds, UK" disabled={busy} />
          </div>

          <div className="field">
            <label className="label">Contact email{needsAccount ? ' *' : ''}</label>
            <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={form.email}
              onChange={(e) => set('email', e.target.value)} placeholder="sales@yourdealership.com" disabled={busy} />
            {errors.email ? <span className="err">{errors.email}</span>
              : needsAccount ? <span className="hint">Shown to customers, and the address you sign in with.</span> : null}
          </div>
        </div>
      )}

      {step === 2 && (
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
                <input type="checkbox" checked={hires && form.modes.rent}
                  onChange={(e) => set('modes', { ...form.modes, rent: e.target.checked })} disabled={busy || !hires} />
                <span>
                  <strong>I rent vehicles</strong><br />
                  <span className="hint">
                    {hires ? 'Listings get a daily rate and a date picker.' : `Hire comes with Growth and Scale. You can switch it on when you upgrade.`}
                  </span>
                </span>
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
            <span className="hint">Upload your own logo from Storefront settings once you are in.</span>
          </div>

          <div className="preview" style={preview}>
            <div className="preview-bar">
              <Mark logo={form.logo} className="store-logo" style={{ width: 30, height: 30, fontSize: 15 }} />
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

      {step === 3 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field">
            <label className="label">Email *</label>
            <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={form.email}
              autoComplete="email" onChange={(e) => set('email', e.target.value)}
              placeholder="you@yourdealership.com" autoFocus disabled={busy} />
            {errors.email && <span className="err">{errors.email}</span>}
          </div>

          <div className="field">
            <label className="label">Password *</label>
            <input className={`input${errors.password ? ' bad' : ''}`} type="password" value={form.password}
              autoComplete="new-password" onChange={(e) => set('password', e.target.value)} disabled={busy} />
            {errors.password ? <span className="err">{errors.password}</span>
              : <span className="hint">At least 8 characters.</span>}
          </div>

          <div className="field">
            <label className="label">Confirm password *</label>
            <input className={`input${errors.confirm ? ' bad' : ''}`} type="password" value={form.confirm}
              autoComplete="new-password" onChange={(e) => set('confirm', e.target.value)} disabled={busy} />
            {errors.confirm && <span className="err">{errors.confirm}</span>}
          </div>

          <div className="preview" style={preview}>
            <div className="preview-bar">
              <Mark logo={form.logo} className="store-logo" style={{ width: 30, height: 30, fontSize: 15 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 680 }}>{form.name || 'Your dealership'}</div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{storeLabel(form.slug)}</div>
              </div>
              <span className="pill pill-green" style={{ marginLeft: 'auto' }}><span className="pill-dot" />Ready</span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
