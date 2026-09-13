import { useState, useRef } from 'react';
import { updateDealership, slugAvailable, uploadLogo, removeLogo } from '../backend';
import { Spinner, toast } from '../components/Ui';
import { IExternal, IUpload, ITrash } from '../components/Icons';
import { slugify, tint, inkOn } from '../lib/format';
import { prepareLogo, isImageLogo } from '../lib/image';
import { Link } from '../lib/router';
import Mark from '../components/Mark';

const PRESETS = ['#2451d6', '#1f6feb', '#0f8a5f', '#0d9488', '#b4472c', '#c2410c', '#6d28d9', '#be185d', '#15171c'];
const LOGOS = ['🚘', '🏁', '🌿', '⚡', '🔧', '🚙', '🏆', '🛞', '✨', '🧭'];

export default function StoreSettings({ dealership, reload }) {
  const [form, setForm] = useState({ ...dealership });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState({});
  const fileInput = useRef(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setMode = (k, v) => setForm((f) => ({ ...f, modes: { ...f.modes, [k]: v } }));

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
      toast('Logo ready — save to put it live', 'success');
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
    if (!form.modes.sale && !form.modes.rent) err.modes = 'Choose at least one — selling, renting, or both';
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
          <Link to={`/d/${dealership.slug}`} className="btn btn-ghost btn-sm"><IExternal />View live</Link>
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
              <div className="url-row">
                <span className="url-prefix">/d/</span>
                <input className={`input${errors.slug ? ' bad' : ''}`} value={form.slug}
                  onChange={(e) => set('slug', slugify(e.target.value))} disabled={saving} />
              </div>
              {errors.slug ? <span className="err">{errors.slug}</span>
                : <span className="hint">Customers reach you at /d/{form.slug || '…'}</span>}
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
            </div>

            <div className="field">
              <label className="label">Phone</label>
              <input className="input" value={form.phone || ''} onChange={(e) => set('phone', e.target.value)} disabled={saving} />
            </div>
          </div>
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Business model</div>
            <div className="sec-s">Turn on whichever you do. Both is fine — customers get a Buy/Rent switch.</div>
          </div>
        </div>
        <div className="sec-bd">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="check">
              <input type="checkbox" checked={form.modes.sale} onChange={(e) => setMode('sale', e.target.checked)} disabled={saving} />
              <span><strong>Sell vehicles</strong><br /><span className="hint">Listings show a sale price and a Buy button.</span></span>
            </label>
            <label className="check">
              <input type="checkbox" checked={form.modes.rent} onChange={(e) => setMode('rent', e.target.checked)} disabled={saving} />
              <span><strong>Rent vehicles</strong><br /><span className="hint">Listings show a daily rate, and customers pick dates.</span></span>
            </label>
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
                  <div className="eyebrow">{form.modes.rent && !form.modes.sale ? 'Vehicle rental' : 'Used car sales'}</div>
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

          <div className="form-acts">
            <button type="button" className="btn btn-ghost" onClick={() => { setForm({ ...dealership }); setErrors({}); }} disabled={saving || !dirty}>
              Discard
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || !dirty}>
              {saving ? <><Spinner size={14} />Saving…</> : 'Save storefront'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
