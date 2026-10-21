import { useState, useRef, useEffect } from 'react';
import { brand } from '../lib/brand';
import { updateDealership, slugAvailable, uploadLogo, removeLogo, paymentsMode } from '../backend';
import { Spinner, toast } from '../components/Ui';
import { IExternal, IUpload, ITrash } from '../components/Icons';
import { slugify, tint, inkOn, distanceUnit } from '../lib/format';
import { CURRENCIES, symbolFor } from '../lib/money';
import { prepareLogo, isImageLogo } from '../lib/image';
import { planFor } from '../lib/plans';
import { SOCIAL_FIELDS, WA_LABELS, waNumber } from '../lib/social';
import { Link } from '../lib/router';
import { storeHref, storeLabel, addressParts } from '../lib/site';
import Mark from '../components/Mark';

/** A short, plain lock note under a toggle the current plan doesn't include. */
const PlanLock = ({ need }) => (
  <p className="hint" style={{ color: 'var(--accent)', marginTop: 4 }}>
    Available on {need} and above. <Link to="/dashboard/billing" className="link-quiet" style={{ fontSize: 'inherit' }}>see plans</Link>.
  </p>
);

const PRESETS = ['#2451d6', '#1f6feb', '#0f8a5f', '#0d9488', '#b4472c', '#c2410c', '#6d28d9', '#be185d', '#15171c'];
const LOGOS = ['🚘', '🏁', '🌿', '⚡', '🔧', '🚙', '🏆', '🛞', '✨', '🧭'];
const TERM_CHOICES = [12, 24, 36, 48, 60, 72];
const HIGHLIGHT_HINTS = [
  'e.g. Every car inspected before it goes out',
  'e.g. Swaps welcome, checked the same day',
  'e.g. 6 months warranty as standard',
];

export default function StoreSettings({ dealership, reload }) {
  const plan = planFor(dealership);
  const [form, setForm] = useState({ ...dealership });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState({});
  const fileInput = useRef(null);

  const [provider, setProvider] = useState('simulated');
  useEffect(() => { paymentsMode().then((m) => setProvider(m.provider)).catch(() => {}); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setMode = (k, v) => setForm((f) => ({ ...f, modes: { ...f.modes, [k]: v } }));

  const setHighlight = (i, value) => setForm((f) => {
    const next = [...(f.highlights || [])];
    next[i] = value;
    // Trailing blanks would render as empty ticks on the storefront.
    while (next.length && !next[next.length - 1]) next.pop();
    return { ...f, highlights: next };
  });

  const toggleTerm = (t) => setForm((f) => {
    const on = (f.financeTerms || []).includes(t);
    const next = on ? f.financeTerms.filter((x) => x !== t) : [...(f.financeTerms || []), t];
    return { ...f, financeTerms: next.sort((a, b) => a - b) };
  });

  const sym = symbolFor(form.currency);
  const defaultEyebrow = form.modes.sale && form.modes.rent ? 'Buy or rent'
    : form.modes.rent ? 'Vehicle rental' : 'Car sales';

  const dirty = JSON.stringify(form) !== JSON.stringify(dealership);

  /**
   * Straight to the bucket, under this dealership's folder — the same tenant
   * rule that guards the tables guards the file. The row only points at it
   * when the form is saved, so a discarded change never changes the storefront.
   */
  const pickLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';           // let them re-pick the same file after a failure
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadLogo(dealership.id, await prepareLogo(file));
      set('logo', url);
      toast('Logo ready. Save to put it live', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setUploading(false);
  };

  const save = async (e) => {
    e.preventDefault();
    const err = {};
    if (!form.name.trim()) err.name = 'Your storefront needs a name';
    if (!form.slug.trim()) err.slug = 'Pick a web address';
    if (!form.modes.sale && !form.modes.rent) err.modes = 'Choose at least one: selling, renting, or both';
    if (Object.keys(err).length === 0) {
      const free = await slugAvailable(form.slug, dealership.id);
      if (!free) err.slug = 'That address is taken, try another';
    }
    setErrors(err);
    if (Object.keys(err).length) { toast('Check the highlighted fields', 'error'); return; }

    setSaving(true);
    try {
      await updateDealership(dealership.id, form);
      // A logo we uploaded and then replaced is nobody's file now.
      if (isImageLogo(dealership.logo) && dealership.logo !== form.logo) {
        await removeLogo(dealership.logo).catch(() => {});
      }
      await reload();
      toast('Storefront updated', 'success');
    } catch (e2) {
      toast(e2.message, 'error');
    }
    setSaving(false);
  };

  // Live preview uses the in-progress form values, not the saved ones.
  const previewVars = {
    '--accent': form.accent,
    '--accent-soft': tint(form.accent, 0.09),
    '--accent-line': tint(form.accent, 0.26),
    '--accent-ink': inkOn(form.accent),
  };

  return (
    <form onSubmit={save}>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Storefront</div>
            <div className="sec-s">How your dealership looks to customers.</div>
          </div>
          <Link to={storeHref(dealership.slug)} className="btn btn-ghost btn-sm"><IExternal />View live</Link>
        </div>

        <div className="sec-bd">
          <div className="fgrid">
            <div className="field">
              <label className="label">Dealership name *</label>
              <input className={`input${errors.name ? ' bad' : ''}`} value={form.name}
                onChange={(e) => set('name', e.target.value)} disabled={saving} />
              {errors.name && <span className="err">{errors.name}</span>}
            </div>

            <div className="field">
              <label className="label">Web address *</label>
              <div className={`url-row${addressParts().after ? ' suffixed' : ''}`}>
                {addressParts().before && <span className="url-prefix">{addressParts().before}</span>}
                <input className={`input${errors.slug ? ' bad' : ''}`} value={form.slug}
                  onChange={(e) => set('slug', slugify(e.target.value))} disabled={saving} />
                {addressParts().after && <span className="url-prefix url-suffix">{addressParts().after}</span>}
              </div>
              {errors.slug ? <span className="err">{errors.slug}</span>
                : <span className="hint">Customers reach you at {storeLabel(form.slug)}</span>}
            </div>

            <div className="field full">
              <label className="label">Tagline</label>
              <input className="input" value={form.tagline || ''} onChange={(e) => set('tagline', e.target.value)}
                placeholder="What makes your dealership worth visiting?" disabled={saving} />
            </div>

            <div className="field">
              <label className="label">Location</label>
              <input className="input" value={form.city || ''} onChange={(e) => set('city', e.target.value)}
                placeholder="Leeds, UK" disabled={saving} />
            </div>

            <div className="field">
              <label className="label">Contact email</label>
              <input className="input" type="email" value={form.email || ''}
                onChange={(e) => set('email', e.target.value)} disabled={saving} />
              <span className="hint">In your footer with an email icon, and where new-order alerts go.</span>
            </div>

            <div className="field">
              <label className="label">Phone for calls</label>
              <input className="input" type="tel" value={form.phone || ''} onChange={(e) => set('phone', e.target.value)}
                disabled={saving} placeholder="+1 305 555 0142" />
              <span className="hint">In your footer with a call icon. WhatsApp has its own number, under Social.</span>
            </div>
          </div>
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Business model</div>
            <div className="sec-s">Turn on whichever you do. Both is fine, and customers get a Buy/Rent switch.</div>
          </div>
        </div>
        <div className="sec-bd">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="check">
              <input type="checkbox" checked={form.modes.sale} onChange={(e) => setMode('sale', e.target.checked)} disabled={saving} />
              <span><strong>Sell vehicles</strong><br /><span className="hint">Listings show a sale price and a Buy button.</span></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={form.modes.rent} disabled={saving || !plan.rentals}
                onChange={(e) => setMode('rent', e.target.checked)} />
              <span><strong>Rent vehicles</strong><br /><span className="hint">Listings show a daily rate, and customers pick dates.</span></span>
            </label>
            {!plan.rentals && <PlanLock need="Growth" />}
            {errors.modes && <span className="err">{errors.modes}</span>}
          </div>
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Branding</div>
            <div className="sec-s">Your colour and mark, applied across your whole storefront.</div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="fgrid">
            <div className="field">
              <label className="label">Accent colour</label>
              <div className="swatches">
                {PRESETS.map((c) => (
                  <button key={c} type="button" className={`swatch${form.accent === c ? ' on' : ''}`}
                    style={{ background: c }} onClick={() => set('accent', c)}
                    aria-label={`Use ${c}`} aria-pressed={form.accent === c} />
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
                <input type="color" value={form.accent} onChange={(e) => set('accent', e.target.value)}
                  style={{ width: 36, height: 32, padding: 2, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface)', cursor: 'pointer' }}
                  aria-label="Custom accent colour" />
                <input className="input mono" value={form.accent} onChange={(e) => set('accent', e.target.value)} style={{ maxWidth: 120 }} />
              </div>
            </div>

            <div className="field">
              <label className="label">Storefront mark</label>

              <div className="logo-pick">
                <Mark logo={form.logo} className="logo-pick-preview" alt="Your storefront mark" />
                <div className="logo-pick-acts">
                  <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
                    onChange={pickLogo} style={{ display: 'none' }} />
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={saving || uploading}
                      onClick={() => fileInput.current?.click()}>
                      {uploading ? <><Spinner size={14} />Uploading…</> : <><IUpload />{isImageLogo(form.logo) ? 'Replace logo' : 'Upload your logo'}</>}
                    </button>
                    {isImageLogo(form.logo) && (
                      <button type="button" className="btn btn-quiet btn-sm" disabled={saving || uploading}
                        onClick={() => set('logo', dealership.logo && !isImageLogo(dealership.logo) ? dealership.logo : '🚘')}>
                        <ITrash />Use an emoji instead
                      </button>
                    )}
                  </div>
                  <span className="hint">PNG, JPG, WEBP or SVG up to 2 MB. Bigger images are scaled to 512px.</span>
                </div>
              </div>

              <div className="swatches" style={{ marginTop: 12 }}>
                {LOGOS.map((l) => (
                  <button key={l} type="button" className={`swatch${form.logo === l ? ' on' : ''}`}
                    style={{ background: 'var(--surface-2)', fontSize: 17, display: 'grid', placeItems: 'center' }}
                    onClick={() => set('logo', l)} aria-label={`Use ${l}`} aria-pressed={form.logo === l}>{l}</button>
                ))}
              </div>
            </div>

            <div className="field full">
              <label className="label">Preview</label>
              <div className="preview" style={previewVars}>
                <div className="preview-bar">
                  <Mark logo={form.logo} className="store-logo" style={{ width: 30, height: 30, fontSize: 15 }} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 680 }}>{form.name || 'Your dealership'}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{form.city || 'Your city'}</div>
                  </div>
                  <span className="pill pill-accent" style={{ marginLeft: 'auto' }}>
                    {form.modes.sale && form.modes.rent ? 'Buy or rent' : form.modes.rent ? 'Rental' : 'Sales'}
                  </span>
                </div>
                <div className="preview-body">
                  <div className="eyebrow">{form.modes.rent && !form.modes.sale ? 'Vehicle rental' : 'Car sales'}</div>
                  <div style={{ fontSize: 21, fontWeight: 740, letterSpacing: '-0.03em', marginTop: 6 }}>
                    {form.name || 'Your dealership'}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6, maxWidth: '48ch' }}>
                    {form.tagline || 'Your tagline goes here.'}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                    <span className="btn btn-primary btn-sm">Buy now</span>
                    <span className="btn btn-ghost btn-sm">Details</span>
                    <span className="pill pill-green"><span className="pill-dot" />Available</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* ── Their words ─────────────────────────────────────── */}
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Your words</div>
            <div className="sec-s">
              What your storefront says above the cars. Leave anything blank and we use a sensible default.
            </div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="fgrid">
            <div className="field">
              <label className="label">Eyebrow</label>
              <input className="input" value={form.heroEyebrow || ''} disabled={saving}
                onChange={(e) => set('heroEyebrow', e.target.value)}
                placeholder={defaultEyebrow} />
              <span className="hint">The small line above your name. Currently “{form.heroEyebrow || defaultEyebrow}”.</span>
            </div>

            <div className="field">
              <label className="label">Headline</label>
              <input className="input" value={form.heroTitle || ''} disabled={saving}
                onChange={(e) => set('heroTitle', e.target.value)} placeholder={form.name} />
              <span className="hint">Defaults to your dealership name.</span>
            </div>

            <div className="field full">
              <label className="label">Opening paragraph</label>
              <textarea className="input" value={form.heroBlurb || ''} disabled={saving}
                onChange={(e) => set('heroBlurb', e.target.value)}
                placeholder={form.tagline || 'What you do, in a sentence.'} />
            </div>

            <div className="field full">
              <label className="label">Three things you want people to know</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[0, 1, 2].map((i) => (
                  <input
                    key={i} className="input" disabled={saving}
                    value={(form.highlights || [])[i] || ''}
                    onChange={(e) => setHighlight(i, e.target.value)}
                    placeholder={HIGHLIGHT_HINTS[i]}
                  />
                ))}
              </div>
              <span className="hint">They appear as ticks under your headline.</span>
            </div>

            <div className="field">
              <label className="label">About heading</label>
              <input className="input" value={form.aboutTitle || ''} disabled={saving}
                onChange={(e) => set('aboutTitle', e.target.value)} placeholder={`About ${form.name || 'us'}`} />
            </div>

            <div className="field">
              <label className="label">Opening hours</label>
              <input className="input" value={form.hours || ''} disabled={saving}
                onChange={(e) => set('hours', e.target.value)} placeholder="Mon–Fri 9–6 · Sat 9–5" />
            </div>

            <div className="field full">
              <label className="label">About your dealership</label>
              <textarea className="input" value={form.aboutBody || ''} disabled={saving} style={{ minHeight: 110 }}
                onChange={(e) => set('aboutBody', e.target.value)}
                placeholder="How long you have been going, how you buy your stock, what customers can expect." />
              <span className="hint">This is the part that makes the site read like yours rather than a template.</span>
            </div>

            <div className="field full">
              <label className="label">Address</label>
              <input className="input" value={form.address || ''} disabled={saving}
                onChange={(e) => set('address', e.target.value)} placeholder="212 Northgate, Leeds LS2 8QT" />
            </div>
          </div>
        </div>
      </div>

      {/* ── Social ──────────────────────────────────────────── */}
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Social</div>
            <div className="sec-s">
              Shown in your storefront footer with the handle beside each icon, so customers can see which account
              it is before they tap. Leave any blank and it doesn't appear at all.
            </div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="fgrid">
            {SOCIAL_FIELDS.map(({ key, label, Icon, phone }) => (
              <div className="field" key={key}>
                <label className="label" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Icon width={14} height={14} />{phone ? `${label} number` : label}
                </label>
                <input className="input" value={form[key] || ''} disabled={saving}
                  onChange={(e) => set(key, e.target.value)}
                  inputMode={phone ? 'tel' : undefined}
                  placeholder={phone ? '0803 123 4567' : '@yourdealership or a full link'} />
                {phone && <WhatsAppCheck raw={form[key]} dealership={form} />}
              </div>
            ))}
          </div>
          {/* The link under every car that opens a chat with this number. */}
          <label className="check" style={{ marginTop: 14 }}>
            <input type="checkbox" checked={form.waOnCars !== false} disabled={saving || !waNumber(form.socialWhatsapp, form)}
              onChange={(e) => set('waOnCars', e.target.checked)} />
            <span><strong>Show a WhatsApp link on every car</strong><br />
              <span className="hint">
                {waNumber(form.socialWhatsapp, form)
                  ? 'Buyers tap it and WhatsApp opens on your number, with a message naming the car and its price, and a link with its photo.'
                  : 'Add your WhatsApp number above to turn this on.'}
              </span></span>
          </label>
          {waNumber(form.socialWhatsapp, form) && form.waOnCars !== false && (
            <div className="field" style={{ marginTop: 12, maxWidth: 320 }}>
              <label className="label">The link says</label>
              <select className="input" value={WA_LABELS[form.waLabel] ? form.waLabel : 'ask'} disabled={saving}
                onChange={(e) => set('waLabel', e.target.value)}>
                {Object.entries(WA_LABELS).map(([key, words]) => <option key={key} value={key}>{words}</option>)}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* ── Selling ─────────────────────────────────────────── */}
      {form.modes.sale && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">Selling</div>
              <div className="sec-s">Finance, and the terms that apply to every car you sell.</div>
            </div>
          </div>
          <div className="sec-bd">
            <label className="check">
              <input type="checkbox" checked={Boolean(form.financeEnabled)} disabled={saving || !plan.finance}
                onChange={(e) => set('financeEnabled', e.target.checked)} />
              <span>
                <strong>Advertise finance</strong><br />
                <span className="hint">Listings get a monthly figure and a calculator buyers can move.</span>
              </span>
            </label>
            {!plan.finance && <PlanLock need="Growth" />}

            {form.financeEnabled && (
              <div className="fgrid" style={{ marginTop: 14 }}>
                <div className="field">
                  <label className="label">Representative APR (%)</label>
                  <input className="input" type="number" step="0.1" value={form.financeApr ?? ''} disabled={saving}
                    onChange={(e) => set('financeApr', e.target.value === '' ? '' : Number(e.target.value))} />
                </div>
                <div className="field">
                  <label className="label">Minimum deposit (%)</label>
                  <input className="input" type="number" value={form.financeDepositPct ?? ''} disabled={saving}
                    onChange={(e) => set('financeDepositPct', e.target.value === '' ? '' : Number(e.target.value))} />
                </div>
                <div className="field full">
                  <label className="label">Terms you offer</label>
                  <div className="chips">
                    {TERM_CHOICES.map((t) => (
                      <button key={t} type="button" disabled={saving}
                        className={`chip${(form.financeTerms || []).includes(t) ? ' on' : ''}`}
                        onClick={() => toggleTerm(t)} aria-pressed={(form.financeTerms || []).includes(t)}>
                        {t} months
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="fgrid" style={{ marginTop: 14 }}>
              <div className="field">
                <label className="label">A reservation holds a car for</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="input" type="number" style={{ maxWidth: 100 }}
                    value={form.reserveHoldHours ?? ''} disabled={saving}
                    onChange={(e) => set('reserveHoldHours', e.target.value === '' ? '' : Number(e.target.value))} />
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>hours</span>
                </div>
                <span className="hint">Shown on the Reserve button and in the confirmation.</span>
              </div>

              <div className="field" style={{ gap: 10 }}>
                <label className="check">
                  <input type="checkbox" checked={form.reserveRefundable !== false} disabled={saving}
                    onChange={(e) => set('reserveRefundable', e.target.checked)} />
                  <span><strong>Deposits are refundable</strong><br />
                    <span className="hint">Say so plainly. It is the difference between an enquiry and a sale.</span></span>
                </label>
              </div>

              <div className="field full" style={{ gap: 10 }}>
                <label className="check">
                  <input type="checkbox" checked={form.testDrives !== false} disabled={saving}
                    onChange={(e) => set('testDrives', e.target.checked)} />
                  <span><strong>Offer test drives</strong><br />
                    <span className="hint">Buyers pick a time; you confirm it or offer the nearest slot.</span></span>
                </label>
                <label className="check">
                  <input type="checkbox" checked={form.partExchange !== false} disabled={saving}
                    onChange={(e) => set('partExchange', e.target.checked)} />
                  <span><strong>Accept car swaps</strong><br />
                    <span className="hint">Buyers can offer their own car as part payment. The enquiry form asks for its plate number and mileage.</span></span>
                </label>
              </div>
            </div>

            <div className="field full" style={{ marginTop: 14 }}>
              <label className="label">What every car comes with</label>
              <textarea className="input" value={form.saleTerms || ''} disabled={saving}
                onChange={(e) => set('saleTerms', e.target.value)}
                placeholder="Duty fully paid, papers ready, and a 3-month engine warranty. Swaps welcome." />
            </div>
          </div>
        </div>
      )}

      {/* ── Hiring ──────────────────────────────────────────── */}
      {form.modes.rent && (
        <div className="sec">
          <div className="sec-hd">
            <div>
              <div className="sec-h">Hiring</div>
              <div className="sec-s">House rules. Any vehicle can override these with its own.</div>
            </div>
          </div>
          <div className="sec-bd">
            <div className="fgrid">
              <div className="field">
                <label className="label">Security deposit ({sym})</label>
                <input className="input" type="number" value={form.rentalDeposit ?? ''} disabled={saving}
                  onChange={(e) => set('rentalDeposit', e.target.value === '' ? null : Number(e.target.value))}
                  placeholder="250" />
                <span className="hint">Held against damage, refunded on return.</span>
              </div>
              <div className="field">
                <label className="label">Minimum hire (days)</label>
                <input className="input" type="number" value={form.rentalMinDays ?? ''} disabled={saving}
                  onChange={(e) => set('rentalMinDays', e.target.value === '' ? '' : Number(e.target.value))} />
              </div>
              <div className="field">
                <label className="label">Maximum hire (days)</label>
                <input className="input" type="number" value={form.rentalMaxDays ?? ''} disabled={saving}
                  placeholder="No limit"
                  onChange={(e) => set('rentalMaxDays', e.target.value === '' ? null : Number(e.target.value))} />
                <span className="hint">The default for every vehicle, though a car can still set its own.</span>
              </div>
              <div className="field">
                <label className="label">Minimum driver age</label>
                <input className="input" type="number" value={form.rentalMinAge ?? ''} disabled={saving}
                  onChange={(e) => set('rentalMinAge', e.target.value === '' ? '' : Number(e.target.value))} />
              </div>
              <div className="field">
                <label className="label">{distanceUnit(form) === 'km' ? 'Kilometres' : 'Miles'} included per day</label>
                <input className="input" type="number" value={form.rentalMileage ?? ''} disabled={saving}
                  onChange={(e) => set('rentalMileage', e.target.value === '' ? null : Number(e.target.value))}
                  placeholder="200" />
              </div>
              <div className="field">
                <label className="label">Insurance excess ({sym})</label>
                <input className="input" type="number" value={form.rentalExcess ?? ''} disabled={saving}
                  onChange={(e) => set('rentalExcess', e.target.value === '' ? null : Number(e.target.value))}
                  placeholder="1000" />
                <span className="hint">What they are liable for if it comes back damaged.</span>
              </div>

              <div className="field">
                <label className="label">Free cancellation up to</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="input" type="number" style={{ maxWidth: 100 }}
                    value={form.rentalCancelHours ?? ''} disabled={saving}
                    onChange={(e) => set('rentalCancelHours', e.target.value === '' ? '' : Number(e.target.value))} />
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>hours before</span>
                </div>
              </div>

              <div className="field">
                <label className="label">Late return fee ({sym} per day)</label>
                <input className="input" type="number" value={form.rentalLateFee ?? ''} disabled={saving}
                  onChange={(e) => set('rentalLateFee', e.target.value === '' ? null : Number(e.target.value))}
                  placeholder="No fee set" />
                <span className="hint">Shown to the customer on the hire agreement before they book. Blank means you haven't set one.</span>
              </div>

              <div className="field full">
                <label className="label">Fuel policy</label>
                <input className="input" value={form.rentalFuelPolicy || ''} disabled={saving}
                  onChange={(e) => set('rentalFuelPolicy', e.target.value)}
                  placeholder="Return it with the same fuel or charge you left with." />
              </div>

              <div className="field full">
                <label className="check">
                  <input type="checkbox" checked={Boolean(form.rentalInsurance)} disabled={saving}
                    onChange={(e) => set('rentalInsurance', e.target.checked)} />
                  <span><strong>Insurance included in your rates</strong><br />
                    <span className="hint">Off tells customers to arrange their own cover.</span></span>
                </label>
              </div>
              <div className="field full">
                <label className="label">Hire terms</label>
                <textarea className="input" value={form.rentalTerms || ''} disabled={saving}
                  onChange={(e) => set('rentalTerms', e.target.value)}
                  placeholder={`Minimum age 21 with a valid driver's licence. 200 ${distanceUnit(form)} a day included, then charged per ${distanceUnit(form)} after.`} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Money ───────────────────────────────────────────── */}
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Taking payment</div>
            <div className="sec-s">What a customer can do at checkout, and in which currency.</div>
          </div>
        </div>
        <div className="sec-bd">
          <div className="fgrid">
            <div className="field">
              <label className="label">Currency</label>
              <select className="input" value={form.currency || 'USD'} disabled={saving}
                onChange={(e) => set('currency', e.target.value)}>
                {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.label} ({c.symbol})</option>)}
              </select>
              <span className="hint">Prices, orders and bookings all use this.</span>
            </div>

            <div className="field">
              <label className="label">Deposit</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" type="number" value={form.depositPct ?? ''}
                  disabled={saving || Number(form.depositFlat) > 0} style={{ maxWidth: 92 }}
                  onChange={(e) => set('depositPct', e.target.value === '' ? '' : Number(e.target.value))} />
                <span style={{ alignSelf: 'center', color: 'var(--muted)', fontSize: 13 }}>% or</span>
                <input className="input" type="number" value={form.depositFlat ?? ''} disabled={saving}
                  onChange={(e) => set('depositFlat', e.target.value === '' ? null : Number(e.target.value))}
                  placeholder={`flat ${sym}`} />
              </div>
              <span className="hint">A flat amount wins over the percentage when both are set.</span>
            </div>

            <div className="field full" style={{ gap: 10 }}>
              <label className="check">
                <input type="checkbox" checked={Boolean(form.acceptDeposit)} disabled={saving || !plan.deposits}
                  onChange={(e) => set('acceptDeposit', e.target.checked)} />
                <span><strong>Let customers pay a deposit online</strong><br />
                  <span className="hint">Reserves the vehicle; you settle the balance in person.</span></span>
              </label>
              <label className="check">
                <input type="checkbox" checked={Boolean(form.acceptFull)} disabled={saving || !plan.deposits}
                  onChange={(e) => set('acceptFull', e.target.checked)} />
                <span><strong>Let customers pay in full online</strong><br />
                  <span className="hint">For hires especially, this is how most bookings get confirmed.</span></span>
              </label>
              {!plan.deposits && <PlanLock need="Starter" />}
            </div>

            <div className="field full">
              <label className="label">Your message on the confirmation screen</label>
              <textarea className="input" value={form.successMessage || ''} disabled={saving}
                onChange={(e) => set('successMessage', e.target.value)}
                placeholder="Thanks. We'll call you within the hour to arrange collection. Ask for Dami." />
              <span className="hint">
                Shown to the customer right after they order, book or pay, under a line that already says what
                they just did. Leave it blank and they only get that line.
              </span>
            </div>

            <div className="field full">
              <div className="notice quiet">
                <span>
                  {provider === 'simulated'
                    ? `${brand()} is in test mode: checkout runs end to end but no card is charged. Once payments go live, these same buttons take real money.`
                    : `Payments are live through ${provider}.`}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="form-acts sticky">
        <button type="button" className="btn btn-ghost" onClick={() => { setForm({ ...dealership }); setErrors({}); }} disabled={saving || !dirty}>
          Discard
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
          {saving ? <><Spinner size={14} />Saving…</> : 'Save storefront'}
        </button>
      </div>
    </form>
  );
}

/**
 * Under the WhatsApp number: whether it will work, in the form WhatsApp
 * needs, and a way to try it. "0803 123 4567" on a naira storefront becomes
 * 234 803 123 4567 by itself; a number we can't place says so before a
 * buyer finds out the hard way.
 */
function WhatsAppCheck({ raw, dealership }) {
  if (!String(raw || '').trim()) return <span className="hint">Include your country code if you’re outside Nigeria.</span>;
  const number = waNumber(raw, dealership);
  if (!number) return <span className="err">We can’t read that as a WhatsApp number. Put the country code first, like 234 803 123 4567.</span>;
  return (
    <span className="hint">
      Chats open on +{number}.{' '}
      <a className="link-quiet" href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 'inherit' }}>Test it</a>
    </span>
  );
}
