import { useState, useEffect, useCallback } from 'react';
import { platformBrand, setBrandName, setLegal, LIVE } from '../backend';
import { brand, applyBrand, DEFAULT_BRAND } from '../lib/brand';
import { toast, Spinner, Confirm } from '../components/Ui';
import { IShield, ICheck, IExternal } from '../components/Icons';
import { Link } from '../lib/router';
import { defaultTerms, defaultPrivacy, missingPlaceholders } from '../marketing/legalText';

/**
 * The platform's own name, and its two legal pages.
 *
 * Renaming is the one change here that touches every screen at once, so it
 * asks for the new name to be typed twice before it happens — the second
 * time is the confirmation, which makes a typo impossible to miss rather
 * than something discovered on the live site an hour later.
 */
export default function Identity() {
  const [name, setName] = useState(brand());
  const [draft, setDraft] = useState(brand());
  const [confirmName, setConfirmName] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(null);

  const [terms, setTerms] = useState('');
  const [privacy, setPrivacy] = useState('');
  const [saved, setSaved] = useState({ terms: '', privacy: '' });
  const [resetting, setResetting] = useState(null);

  const load = useCallback(async () => {
    try {
      const s = await platformBrand();
      const here = s.name || DEFAULT_BRAND;
      setName(here);
      setDraft(here);
      // An empty override means "the wording that ships" — so that is what
      // goes in the editor, ready to be changed rather than written afresh.
      const t = s.terms || defaultTerms(here);
      const p = s.privacy || defaultPrivacy(here);
      setTerms(t); setPrivacy(p);
      setSaved({ terms: t, privacy: p });
    } catch (err) { console.warn('platformBrand:', err.message); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const rename = async () => {
    setAsking(false);
    setBusy('name');
    try {
      const next = await setBrandName(draft.trim());
      applyBrand(next);
      setName(next);
      toast(`This is ${next} now. Reloading so every page catches up`, 'success');
      setTimeout(() => window.location.reload(), 900);
    } catch (err) { toast(err.message, 'error'); setBusy(null); }
  };

  const saveLegal = async () => {
    setBusy('legal');
    try {
      await setLegal({ privacy, terms });
      setSaved({ terms, privacy });
      toast('Saved, both pages are live', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(null);
  };

  const legalDirty = terms !== saved.terms || privacy !== saved.privacy;
  const gaps = [...new Set([...missingPlaceholders(terms), ...missingPlaceholders(privacy)])];
  const nameOk = draft.trim().length >= 2 && draft.trim().length <= 40 && draft.trim() !== name;

  return (
    <>
      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">What this platform is called</div>
            <div className="sec-s">
              Used everywhere the product names itself: the landing page, both legal pages, every
              dashboard, the footer of every storefront, and the title in the browser tab.
            </div>
          </div>
          <span className="pill pill-accent">{name}</span>
        </div>
        <div className="sec-bd">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div className="field" style={{ flex: 1, minWidth: 220 }}>
              <label className="label" htmlFor="brand-name">New name</label>
              <input id="brand-name" className="input" value={draft} maxLength={40} disabled={busy === 'name'}
                onChange={(e) => setDraft(e.target.value)} placeholder={DEFAULT_BRAND} />
            </div>
            <button type="button" className="btn btn-primary" disabled={!nameOk || busy === 'name'}
              onClick={() => { setConfirmName(''); setAsking(true); }}>
              {busy === 'name' ? <Spinner size={14} /> : 'Rename the platform'}
            </button>
          </div>
          <p className="hint" style={{ marginTop: 10, display: 'flex', gap: 7, alignItems: 'flex-start' }}>
            <IShield />
            <span>
              Nothing else changes: not the web address, not a dealership's own branding, not a single
              storefront. Dealerships keep their own names. This is only what sits underneath them.
              {!LIVE && ' In demo mode the new name is kept in this browser only.'}
            </span>
          </p>
        </div>
      </div>

      <div className="sec">
        <div className="sec-hd">
          <div>
            <div className="sec-h">Terms and privacy</div>
            <div className="sec-s">
              What everyone agrees to. The wording that ships is Nigeria-first, with the NDPA as the
              backbone and an eye on GDPR for dealerships trading in the UK and EU, and it is yours to change.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/terms" className="btn btn-ghost btn-sm"><IExternal />Terms</Link>
            <Link to="/privacy" className="btn btn-ghost btn-sm"><IExternal />Privacy</Link>
          </div>
        </div>
        <div className="sec-bd">
          {gaps.length > 0 && (
            <div className="notice" style={{ marginTop: 0 }}>
              <span>
                <strong>Still to fill in:</strong> {gaps.join(', ')}. These show on the live pages exactly as
                written, so anyone reading them can see they are unfinished.
              </span>
            </div>
          )}

          <LegalEditor label="Terms of Service" value={terms} onChange={setTerms} busy={busy === 'legal'}
            onReset={() => setResetting('terms')} />
          <LegalEditor label="Privacy Policy" value={privacy} onChange={setPrivacy} busy={busy === 'legal'}
            onReset={() => setResetting('privacy')} />

          <p className="hint" style={{ marginBottom: 14 }}>
            Formatting: <span className="mono"># </span> for the title,
            <span className="mono"> ## </span> for a heading,
            <span className="mono"> - </span> for a bullet,
            <span className="mono"> **bold** </span> for bold. A blank line starts a new paragraph.
            Nothing else is treated as markup.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-primary" onClick={saveLegal} disabled={!legalDirty || busy === 'legal'}>
              {busy === 'legal' ? <Spinner size={14} /> : <><ICheck />Publish both pages</>}
            </button>
            {legalDirty && (
              <button type="button" className="btn btn-ghost" disabled={busy === 'legal'}
                onClick={() => { setTerms(saved.terms); setPrivacy(saved.privacy); }}>Undo changes</button>
            )}
          </div>
        </div>
      </div>

      {asking && (
        <Confirm
          title={`Rename ${name} to “${draft.trim()}”?`}
          message={
            <>
              Every page that names the platform will say <strong>{draft.trim()}</strong> instead,
              including both legal pages, which people have already agreed to. Type the new name to confirm.
              <input className="input" style={{ marginTop: 12 }} autoFocus value={confirmName}
                placeholder={draft.trim()} onChange={(e) => setConfirmName(e.target.value)} />
            </>
          }
          confirmLabel="Rename it"
          confirmDisabled={confirmName.trim() !== draft.trim()}
          onConfirm={rename}
          onCancel={() => setAsking(false)}
        />
      )}

      {resetting && (
        <Confirm
          title={`Go back to the wording that ships?`}
          message="Whatever you have written in this box is replaced by the original text. Nothing is published until you press Publish, so you can still change your mind after this."
          confirmLabel="Restore the original"
          onConfirm={() => {
            if (resetting === 'terms') setTerms(defaultTerms(name));
            else setPrivacy(defaultPrivacy(name));
            setResetting(null);
          }}
          onCancel={() => setResetting(null)}
        />
      )}
    </>
  );
}

function LegalEditor({ label, value, onChange, busy, onReset }) {
  return (
    <div className="field" style={{ marginBottom: 16 }}>
      <div className="spread" style={{ marginBottom: 6 }}>
        <span className="label" style={{ margin: 0 }}>{label}</span>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset} disabled={busy}>
          Restore the original
        </button>
      </div>
      <textarea className="input legal-edit" rows={12} value={value} disabled={busy}
        onChange={(e) => onChange(e.target.value)} spellCheck />
      <span className="hint">{value.length.toLocaleString()} characters</span>
    </div>
  );
}
