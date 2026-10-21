import { useState, useEffect } from 'react';
import { platformBrand, setSupportContact } from '../backend';
import { CONTACT_EMAIL } from '../marketing/legalText';
import { toast, Spinner } from '../components/Ui';

/**
 * Where dealers get help: the email and WhatsApp number on every dealer's
 * Get help panel. What each plan shows follows the pricing cards.
 */
export default function SupportSettings() {
  const [saved, setSaved] = useState({ email: '', whatsapp: '' });
  const [draft, setDraft] = useState({ email: '', whatsapp: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    platformBrand().then((s) => {
      const v = { email: s.supportEmail || '', whatsapp: s.supportWhatsapp || '' };
      setSaved(v); setDraft(v);
    }).catch(() => {});
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const v = await setSupportContact(draft.email.trim(), draft.whatsapp.trim());
      setSaved(v); setDraft(v);
      toast('Saved. Every dealer\'s Get help shows these now', 'success');
    } catch (err) { toast(err.message, 'error'); }
    setBusy(false);
  };

  const changed = draft.email.trim() !== saved.email || draft.whatsapp.trim() !== saved.whatsapp;

  return (
    <div className="sec" id="support">
      <div className="sec-hd">
        <div>
          <div className="sec-h">Support</div>
          <div className="sec-s">
            What dealers see under Get help in their dashboard. Free and Starter get the email. Growth gets the email
            and WhatsApp, and is answered first. Scale sees their account manager, if they have one, and otherwise the
            same as Growth.
          </div>
        </div>
      </div>
      <div className="sec-bd">
        <div className="care-grid" style={{ maxWidth: 640 }}>
          <div className="field">
            <label className="label" htmlFor="sup-email">Support email</label>
            <input id="sup-email" className="input" type="email" value={draft.email} placeholder={CONTACT_EMAIL}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })} disabled={busy} />
            <span className="hint">Empty means {CONTACT_EMAIL}, the address on your Terms.</span>
          </div>
          <div className="field">
            <label className="label" htmlFor="sup-wa">Support WhatsApp</label>
            <input id="sup-wa" className="input" value={draft.whatsapp} placeholder="+234 801 234 5678"
              onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })} disabled={busy} />
            <span className="hint">With the country code. Empty means email only.</span>
          </div>
        </div>
        <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 12 }} disabled={!changed || busy} onClick={save}>
          {busy ? <Spinner size={14} /> : 'Save'}
        </button>
      </div>
    </div>
  );
}
