import { useState, useEffect, useRef, useCallback } from 'react';
import { askAssistant, sendFeedback, LIVE } from '../backend';
import { IChat, IClose, ISend, ICheck } from '../components/Icons';
import { Spinner } from '../components/Ui';

const CATEGORIES = [
  { id: 'praise', label: 'Praise' },
  { id: 'complaint', label: 'Complaint' },
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'other', label: 'Something else' },
];

const storeKey = (slug) => `forecourt.assistant.${slug}`;
const TTL_MS = 24 * 60 * 60 * 1000;
const load = (slug) => {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(slug)));
    if (!raw?.msgs || !raw.savedAt || Date.now() - raw.savedAt > TTL_MS) return [];
    return raw.msgs;
  } catch { return []; }
};
const keep = (slug, msgs) => {
  try { localStorage.setItem(storeKey(slug), JSON.stringify({ msgs: msgs.slice(-30), savedAt: Date.now() })); }
  catch { /* private mode */ }
};

/**
 * A dealership's own assistant, bottom-right on its storefront (Scale plan).
 *
 * The conversation lives in this browser's localStorage and nowhere else —
 * the server keeps no transcript. It's kept for 24 hours since the last
 * message, or until "New conversation" clears it. Replies come back signed,
 * and are sent back exactly as received, so the server can tell its own
 * words from anything edited in between. Messages marked `local` (the
 * greeting, errors, "sent") are shown but never sent as history.
 */
export default function Assistant({ dealership, signedIn, onOffer }) {
  const slug = dealership.slug;
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(() => load(slug));
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);   // { category, text, contact }
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [offer, setOffer] = useState(null);         // { vehicleId, action, from, to }
  const input = useRef(null);
  const end = useRef(null);

  useEffect(() => { keep(slug, msgs); }, [slug, msgs]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, feedback, open, sending]);

  // Toasts live in the same corner; lift them clear while the button is here.
  useEffect(() => {
    document.body.classList.add('has-assistant');
    return () => document.body.classList.remove('has-assistant');
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    input.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    // On a phone the panel is the whole screen; the page behind shouldn't scroll.
    const small = window.matchMedia('(max-width: 680px)').matches;
    const prev = document.body.style.overflow;
    if (small) document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);

  const send = useCallback(async (text) => {
    const message = String(text ?? draft).trim();
    if (!message || sending) return;
    setDraft('');
    setOffer(null);
    const history = msgs.filter((m) => !m.local).slice(-10).map(({ role, text: t, sig }) => ({ role, text: t, sig }));
    setMsgs((m) => [...m, { role: 'user', text: message }]);
    setSending(true);
    try {
      const res = await askAssistant({ slug, message, history });
      setMsgs((m) => [...m, { role: 'model', text: res.reply, sig: res.sig }]);
      if (res.feedbackDraft) setFeedback({ ...res.feedbackDraft, contact: '' });
      if (res.offer) setOffer(res.offer);
    } catch (err) {
      setMsgs((m) => [...m, { role: 'model', text: err.message, local: true, error: true }]);
    }
    setSending(false);
  }, [draft, sending, msgs, slug]);

  // "New conversation" starts a clean slate — an unsent feedback draft or
  // offer from the conversation being cleared would be an orphan without it.
  const resetConversation = () => { setMsgs([]); setFeedback(null); setOffer(null); setDraft(''); };

  const submitFeedback = async () => {
    const body = feedback.text.trim();
    if (!body) return;
    setSendingFeedback(true);
    try {
      await sendFeedback({ slug, category: feedback.category, body, contact: feedback.contact.trim() });
      setFeedback(null);
      setMsgs((m) => [...m, { role: 'model', text: `Sent to ${dealership.name}. Thank you.`, local: true, sent: true }]);
    } catch (err) {
      setMsgs((m) => [...m, { role: 'model', text: err.message, local: true, error: true }]);
    }
    setSendingFeedback(false);
  };

  const starters = [
    dealership.modes?.rent && 'What can I hire this weekend?',
    dealership.financeEnabled && 'Do you do finance?',
    signedIn ? 'Where is my order?' : 'Where are you based?',
  ].filter(Boolean);

  if (!open) {
    return (
      <button type="button" className="asst-fab" onClick={() => setOpen(true)} aria-label={`Ask ${dealership.name}`}>
        <IChat width={24} height={24} />
      </button>
    );
  }

  return (
    <div className="asst" role="dialog" aria-label={`${dealership.name} assistant`}>
      <div className="asst-top">
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="asst-name">{dealership.name}</div>
          <div className="asst-sub">{LIVE ? 'Assistant · usually answers in seconds' : 'Demo assistant — scripted answers'}</div>
        </div>
        {msgs.length > 0 && (
          <button type="button" className="asst-new" onClick={resetConversation} aria-label="Start a new conversation">
            New conversation
          </button>
        )}
        <button type="button" className="asst-x" onClick={() => setOpen(false)} aria-label="Close"><IClose /></button>
      </div>

      <div className="asst-body">
        {/* Written here, not by the model — opening the chat costs nothing. */}
        <div className="asst-msg model">
          Hi — I'm {dealership.name}'s assistant. Ask about any car here, prices{dealership.modes?.rent ? ', hire rates' : ''}
          {signedIn ? ', or an order you have with us' : ''}.
        </div>

        {msgs.length === 0 && (
          <div className="asst-starters">
            {starters.map((s) => (
              <button key={s} type="button" className="asst-chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}

        {msgs.map((m, i) => (
          <div key={i} className={`asst-msg ${m.role}${m.error ? ' error' : ''}${m.sent ? ' sent' : ''}`}>
            {m.sent && <ICheck width={13} height={13} />}{m.text}
          </div>
        ))}

        {sending && <div className="asst-msg model typing"><span /><span /><span /></div>}

        {feedback && (
          <div className="asst-fb">
            <div className="asst-fb-h">Send this to {dealership.name}?</div>
            <select className="input" value={feedback.category} disabled={sendingFeedback}
              onChange={(e) => setFeedback((f) => ({ ...f, category: e.target.value }))} aria-label="Kind of feedback">
              {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <textarea className="input" value={feedback.text} disabled={sendingFeedback} maxLength={1000}
              onChange={(e) => setFeedback((f) => ({ ...f, text: e.target.value }))} aria-label="Your feedback" />
            <input className="input" value={feedback.contact} disabled={sendingFeedback} maxLength={200}
              onChange={(e) => setFeedback((f) => ({ ...f, contact: e.target.value }))}
              placeholder="How they can reach you (optional)" />
            <div className="asst-fb-acts">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFeedback(null)} disabled={sendingFeedback}>
                Don't send
              </button>
              <button type="button" className="btn btn-primary btn-sm grow" onClick={submitFeedback}
                disabled={sendingFeedback || !feedback.text.trim()}>
                {sendingFeedback ? <Spinner size={13} /> : 'Send'}
              </button>
            </div>
          </div>
        )}

        {offer && (
          <div className="asst-offer">
            <div className="asst-offer-h">Ready to continue?</div>
            <button type="button" className="btn btn-primary btn-sm grow"
              onClick={() => { onOffer?.(offer); setOffer(null); }}>
              Continue to checkout
            </button>
          </div>
        )}
        <div ref={end} />
      </div>

      <form className="asst-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input ref={input} className="input" value={draft} onChange={(e) => setDraft(e.target.value)}
          placeholder="Ask about a car…" maxLength={800} disabled={sending} aria-label="Your message" />
        <button type="submit" className="asst-send" disabled={sending || !draft.trim()} aria-label="Send message">
          <ISend width={17} height={17} />
        </button>
      </form>
      <div className="asst-foot">AI assistant — it can be wrong. The listing is the final word on price and dates.</div>
    </div>
  );
}
