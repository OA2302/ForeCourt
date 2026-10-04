import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { cardUrl } from '../lib/image';
import { askAssistant, sendFeedback, assistantHistory, clearAssistantChat, LIVE } from '../backend';
import { IChat, IClose, ISend, ICheck, ICar } from '../components/Icons';
import { Spinner } from '../components/Ui';
import { moneyIn, daysBetween } from '../lib/format';
import { imagesFor } from '../lib/offer';
import { contactLinks } from '../lib/social';

const CATEGORIES = [
  { id: 'praise', label: 'Praise' },
  { id: 'complaint', label: 'Complaint' },
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'other', label: 'Something else' },
];

const storeKey = (slug) => `forecourt.assistant.${slug}`;
// Set when a card in the chat opens a listing or a checkout, so the chat is
// open again when the visitor comes back rather than folded to its button.
const reopenKey = (slug) => `forecourt.assistant.reopen.${slug}`;
const TTL_MS = 24 * 60 * 60 * 1000;
// A signed-out chat this recent goes with them when they sign in: they were
// mid-conversation, likely sent to sign in by the checkout. An older one
// could be somebody else's at a shared computer, so it stays behind.
const ADOPT_MS = 2 * 60 * 60 * 1000;

const forget = (slug) => { try { localStorage.removeItem(storeKey(slug)); } catch { /* private mode */ } };
/**
 * This browser's copy of a signed-out conversation. Only those are written
 * here, marked `guest`. A copy without the mark was written signed in, by an
 * older version of this file, and can hold someone's orders, so it is
 * deleted rather than shown to whoever uses this computer next.
 */
const read = (slug) => {
  const none = { msgs: [], savedAt: 0 };
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(slug)));
    if (raw && !raw.guest) { forget(slug); return none; }
    if (!raw?.msgs || !raw.savedAt || Date.now() - raw.savedAt > TTL_MS) return none;
    return { msgs: raw.msgs, savedAt: raw.savedAt };
  } catch { return none; }
};
const keep = (slug, msgs) => {
  if (!msgs.length) { forget(slug); return; }
  try { localStorage.setItem(storeKey(slug), JSON.stringify({ msgs: msgs.slice(-30), savedAt: Date.now(), guest: true })); }
  catch { /* private mode */ }
};

/**
 * The conversation as history for the server: what was really said, each
 * reply with its signature. A question that only ever got an error back (a
 * limit, a dropped connection) is left out, or the next "hi" gets an answer
 * to something the visitor has long since moved on from.
 */
const asHistory = (msgs) => msgs
  .filter((m, i) => !m.local && !(m.role === 'user' && (!msgs[i + 1] || msgs[i + 1].error)))
  .map(({ role, text, sig }) => ({ role, text, sig }));

// Models like typographic hyphens and thin spaces ("2026‑10‑23", "9.9 %");
// plain ones read the same and let the contact details below be found.
const plain = (s) => String(s ?? '')
  .replace(/[‐‑]/g, '-')
  .replace(/\s*[  ]%/g, '%')          // "9.9 %" → "9.9%"
  .replace(/[\s  ]+\/(day|week|month)\b/g, '/$1')   // "$1,350 /day" → "$1,350/day"
  .replace(/(\d)[\s  ]+([kKmM])\b/g, '$1$2')        // "$30 k" → "$30k"
  .replace(/[  ]/g, ' ');

const mapsHref = (address) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A number matches however it's spaced or punctuated: "+1 305 555 0142",
// "+1-305-555-0142" and "(305) 555-0142" are all the same phone.
const digitsPattern = (value) => {
  const digits = String(value).replace(/\D/g, '');
  return digits.length >= 7 ? `\\+?${digits.split('').join('[\\s().-]*')}` : null;
};

/**
 * The dealership's own contact details, as things a reply can link: email,
 * phone and WhatsApp open the app that handles them, a social handle opens
 * the profile, and the address opens a map. Only the dealership's real
 * details are ever linked — nothing else the model writes becomes a link.
 */
function linkTargets(d) {
  const targets = contactLinks(d).map((c) => ({
    kind: c.key,
    re: (['phone', 'socialWhatsapp'].includes(c.key) && digitsPattern(c.display)) || escape(c.display),
    href: c.href,
    external: c.external,
  }));
  const address = String(d.address || '').trim();
  if (address) {
    targets.push({ re: escape(address), href: mapsHref(address), external: true });
    // A reply that shortens it to the street still gets the map.
    const street = address.split(',')[0].trim();
    if (street.length >= 8 && street !== address) targets.push({ re: escape(street), href: mapsHref(address), external: true });
  }
  return targets.map((t) => ({ ...t, re: new RegExp(t.re, 'i') }));
}

function Linked({ text, targets }) {
  const out = [];
  let rest = plain(text);
  while (rest) {
    let best = null;
    for (const t of targets) {
      const m = t.re.exec(rest);
      if (m && (!best || m.index < best.m.index || (m.index === best.m.index && m[0].length > best.m[0].length))) best = { m, t };
    }
    if (!best) { out.push(rest); break; }
    // One number for calls and WhatsApp: straight after "WhatsApp" it opens
    // WhatsApp, anywhere else it rings.
    const lead = rest.slice(Math.max(0, best.m.index - 24), best.m.index);
    if (best.t.kind === 'phone' && /whats\s?app\W*$/i.test(lead)) {
      const number = best.m[0];
      const wa = targets.find((t) => t.kind === 'socialWhatsapp' && t.re.test(number));
      if (wa) best = { ...best, t: wa };
    }
    if (best.m.index) out.push(rest.slice(0, best.m.index));
    out.push(
      <a key={out.length} className="asst-link" href={best.t.href}
        {...(best.t.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
        {best.m[0]}
      </a>,
    );
    rest = rest.slice(best.m.index + best.m[0].length);
  }
  return out;
}

/** Which side of a car a card shows: the only one it has, or the one being browsed. */
const sideFor = (v, mode) => (v.forSale && !v.forRent ? 'sale' : v.forRent && !v.forSale ? 'rent' : mode);

const dayOf = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

const ACTION_LABEL = {
  rent: 'Hire', reserve: 'Reserve with a deposit', full: 'Buy outright', finance: 'Finance application', test_drive: 'Test drive',
};
// The button says what it does — "Continue to checkout" is wrong for a test drive.
const ACTION_BUTTON = {
  rent: 'Book these dates', reserve: 'Reserve it', full: 'Continue to checkout', finance: 'Start the application', test_drive: 'Book the test drive',
};
const slotOf = (at) => new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function CarCards({ ids, byId, mode, side: asked, money, onOpen }) {
  const cars = ids.map((id) => byId.get(id)).filter(Boolean);
  if (!cars.length) return null;
  return (
    <div className="asst-cars">
      {cars.map((v) => {
        // The side the conversation was about (hire or sale), when the car has
        // it — a question about hiring shows day rates, not sale prices.
        const side = (asked === 'rent' && v.forRent) || (asked === 'sale' && v.forSale) ? asked : sideFor(v, mode);
        const img = imagesFor(v, side)[0];
        return (
          <button key={v.id} type="button" className="asst-car" onClick={() => onOpen(v, side)}>
            <span className="asst-car-img">{img ? <img src={cardUrl(img) || img} alt="" loading="lazy" decoding="async" /> : <ICar />}</span>
            <span className="asst-car-name">{v.year} {v.name}</span>
            <span className="asst-car-price">
              {side === 'rent' ? (v.dailyRate ? `${money(v.dailyRate)}/day` : '') : (v.price ? money(v.price) : '')}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OfferCard({ offer, byId, money, onGo }) {
  const v = byId.get(offer.vehicleId);
  if (!v) return null;
  const rent = offer.action === 'rent';
  const img = imagesFor(v, rent ? 'rent' : 'sale')[0];
  const days = rent && offer.from && offer.to ? daysBetween(offer.from, offer.to) : 0;
  const detail = rent
    ? (days ? `${dayOf(offer.from)} → ${dayOf(offer.to)} · ${days} day${days === 1 ? '' : 's'}` : 'Pick your dates at checkout')
    : offer.action === 'test_drive'
      ? (offer.driveAt ? slotOf(offer.driveAt) : 'Pick a time at checkout')
      : (v.price ? money(v.price) : '');
  return (
    <div className="asst-offer">
      <div className="asst-offer-car">
        <span className="asst-offer-img">{img ? <img src={cardUrl(img) || img} alt="" decoding="async" /> : <ICar />}</span>
        <span style={{ minWidth: 0 }}>
          <span className="asst-offer-name">{v.year} {v.name}</span>
          <span className="asst-offer-sub">{ACTION_LABEL[offer.action]}{detail ? ` · ${detail}` : ''}</span>
        </span>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={onGo}>{ACTION_BUTTON[offer.action] || 'Continue to checkout'}</button>
    </div>
  );
}

/**
 * A dealership's own assistant, bottom-right on its storefront (Scale plan).
 *
 * Signed out, the conversation lives in this browser's localStorage and
 * nowhere else, for 24 hours since the last message or until "New
 * conversation" clears it. Signed in, it is the account's: the server keeps
 * it with this dealership alone, so it carries on from any device and never
 * turns up on another showroom's storefront, and none of it is written to
 * this browser. Replies come back signed, and are sent back exactly as
 * received, so the server can tell its own words from anything edited in
 * between. Messages marked `local` (errors, "sent") are shown but never sent
 * as history.
 *
 * A reply can carry photo cards and a checkout card. Both stay on the message
 * they came with — answering "ok" to an offer doesn't take the button away —
 * and both draw from the listings already on the page, so a car in the chat
 * is the same car, photos and all, as the one on the grid.
 */
export default function Assistant({ dealership, signedIn, vehicles = [], mode = 'sale', onOffer, onOpenCar }) {
  const slug = dealership.slug;
  const [open, setOpen] = useState(() => { try { return Boolean(sessionStorage.getItem(reopenKey(slug))); } catch { return false; } });
  const [msgs, setMsgs] = useState(() => (signedIn ? [] : read(slug).msgs));
  // Fetching the saved conversation, or deleting it: sending waits.
  const [restoring, setRestoring] = useState(false);
  // For the effect below that writes to localStorage, which must never write
  // a signed-in conversation there.
  const signedInNow = useRef(signedIn);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null);   // { category, text, contact }
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const input = useRef(null);
  const end = useRef(null);
  // True mid-word in a Chinese, Japanese or Korean keyboard, where Enter
  // picks a candidate rather than finishing a sentence.
  const composing = useRef(false);

  const money = useMemo(() => moneyIn(dealership.currency), [dealership.currency]);
  const byId = useMemo(() => new Map(vehicles.map((v) => [v.id, v])), [vehicles]);
  const targets = useMemo(() => linkTargets(dealership), [dealership]);

  useEffect(() => { try { sessionStorage.removeItem(reopenKey(slug)); } catch { /* private mode */ } }, [slug]);

  // Signing in, the account's saved conversation with this dealership comes
  // back, and the one they were having signed out a moment ago goes on the
  // end of it rather than vanishing. Signing out, the account's conversation
  // leaves the screen with them. If the server can't be reached for it, the
  // chat still works; it just isn't kept past this page.
  useEffect(() => {
    const was = signedInNow.current;
    signedInNow.current = signedIn;
    if (!signedIn) {
      if (was) setMsgs(read(slug).msgs);
      return undefined;
    }
    let live = true;
    const guest = read(slug);
    const adopt = Date.now() - guest.savedAt < ADOPT_MS ? asHistory(guest.msgs) : [];
    setMsgs(adopt.length ? guest.msgs : []);
    setRestoring(true);
    assistantHistory({ slug, adopt })
      .then(({ messages = [], adopted = 0 }) => {
        if (!live) return;
        forget(slug);
        // What was handed over stays as it is on screen, photo cards and
        // all, after everything saved before it. Had the server refused any
        // of it, its own copy is the one to trust.
        setMsgs((now) => (adopted === adopt.length ? [...messages.slice(0, messages.length - adopted), ...now] : messages));
      })
      .catch(() => { /* not reachable: carry on with what's on screen */ })
      .finally(() => { if (live) setRestoring(false); });
    return () => { live = false; };
  }, [signedIn, slug]);

  // Only a signed-out conversation is ever written to this browser.
  useEffect(() => { if (!signedInNow.current) keep(slug, msgs); }, [slug, msgs]);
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

  // Leaving the chat for a listing or a checkout — come back to it open.
  const leaveFor = (go) => {
    try { sessionStorage.setItem(reopenKey(slug), '1'); } catch { /* private mode */ }
    go();
  };

  const send = useCallback(async (text) => {
    const message = String(text ?? draft).trim();
    if (!message || sending || restoring) return;
    setDraft('');
    const history = asHistory(msgs).slice(-10);
    setMsgs((m) => [...m, { role: 'user', text: message }]);
    setSending(true);
    try {
      // What the visitor can already see, so the same checkout button is not
      // repeated under every answer to every follow-up question.
      const lastOffer = [...msgs].reverse().find((m) => m.offer)?.offer || null;
      const res = await askAssistant({ slug, message, history, lastOffer });
      const reply = String(res.reply || '').trim();
      setMsgs((m) => [...m, {
        role: 'model',
        // Belt and braces with the function's own guard: a bubble with
        // nothing in it is worse than an apology.
        text: reply || 'Sorry, I lost my thread there. Ask me again?',
        sig: reply ? res.sig : undefined,
        offer: res.offer || null, cars: Array.isArray(res.cars) ? res.cars : [], carsFor: res.carsFor || null,
      }]);
      if (res.feedbackDraft) setFeedback({ ...res.feedbackDraft, contact: '' });
    } catch (err) {
      setMsgs((m) => [...m, { role: 'model', text: err.message, local: true, error: true }]);
    }
    setSending(false);
  }, [draft, sending, restoring, msgs, slug]);

  /**
   * Enter sends where there is a real keyboard, and starts a new line where
   * there isn't. On a phone the return key is the only way to break a line,
   * and stealing it to submit means every half-finished thought gets sent —
   * so touch keyboards keep it, and the send button is how you send. Shift
   * and Enter is always a new line, wherever you are.
   */
  const typesOnAKeyboard = () => {
    try { return window.matchMedia('(hover: hover) and (pointer: fine)').matches; }
    catch { return true; }
  };

  const onDraftKey = (e) => {
    if (e.key !== 'Enter' || e.shiftKey || composing.current || e.nativeEvent?.isComposing) return;
    if (!typesOnAKeyboard()) return;
    e.preventDefault();
    send();
  };

  // Grow with what's typed, up to three lines, then scroll inside itself —
  // the same shape every other chat box has. Keyed on `open` as well as the
  // draft: the box does not exist until the panel does, and opening it is not
  // a change to the draft, so the first sizing never ran.
  useEffect(() => {
    const el = input.current;
    if (!el || el.tagName !== 'TEXTAREA') return;
    const style = getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || 20;
    const chrome = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, line * 3 + chrome)}px`;
  }, [draft, open]);

  // "New conversation" starts a clean slate — an unsent feedback draft from
  // the conversation being cleared would be an orphan without it.
  const resetConversation = () => {
    setMsgs([]); setFeedback(null); setDraft('');
    forget(slug);
    if (!signedIn) return;
    // The saved copy goes too, before anything new is sent, so the next
    // message can't land in the old conversation as it is deleted.
    setRestoring(true);
    clearAssistantChat({ slug }).catch(() => {}).finally(() => setRestoring(false));
  };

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

  // The way a person on the desk would open — and no "Eko Crown Motors's".
  const sells = dealership.modes?.sale;
  const rents = dealership.modes?.rent;
  const greeting = `Hi, welcome to ${dealership.name}! 👋 ${
    sells && rents ? 'Looking to buy, or hiring for something special?'
      : rents ? 'What are you looking to hire, and when for?'
        : 'What kind of car are you after?'
  } Ask me anything${signedIn ? ', including where your order is' : ''}.`;

  const starters = [
    dealership.modes?.rent && 'What can I hire this weekend?',
    dealership.modes?.sale && 'Show me what you have for sale',
    dealership.financeEnabled && 'Do you do finance?',
    signedIn ? 'Where is my order?' : 'Where are you based?',
  ].filter(Boolean).slice(0, 3);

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
          <div className="asst-sub">{LIVE ? 'Assistant · usually answers in seconds' : 'Demo assistant, scripted answers'}</div>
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
        <div className="asst-msg model">{greeting}</div>

        {msgs.length === 0 && !restoring && (
          <div className="asst-starters">
            {starters.map((s) => (
              <button key={s} type="button" className="asst-chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}

        {msgs.map((m, i) => (
          <div key={i} className={`asst-turn ${m.role}`}>
            <div className={`asst-msg ${m.role}${m.error ? ' error' : ''}${m.sent ? ' sent' : ''}`}>
              {m.sent && <ICheck width={13} height={13} />}
              {m.role === 'model' && !m.local ? <Linked text={m.text} targets={targets} /> : m.text}
            </div>
            {m.cars?.length > 0 && (
              <CarCards ids={m.cars} byId={byId} mode={mode} side={m.carsFor} money={money}
                onOpen={(v, side) => leaveFor(() => onOpenCar?.(v, side))} />
            )}
            {m.offer && (
              <OfferCard offer={m.offer} byId={byId} money={money}
                onGo={() => leaveFor(() => onOffer?.(m.offer))} />
            )}
          </div>
        ))}

        {(sending || restoring) && <div className="asst-msg model typing"><span /><span /><span /></div>}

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
        <div ref={end} />
      </div>

      <form className="asst-in" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <textarea
          ref={input}
          className="input asst-draft"
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onDraftKey}
          onCompositionStart={() => { composing.current = true; }}
          onCompositionEnd={() => { composing.current = false; }}
          placeholder="Ask about a car…"
          maxLength={800}
          disabled={sending || restoring}
          aria-label="Your message"
        />
        <button type="submit" className="asst-send" disabled={sending || restoring || !draft.trim()} aria-label="Send message">
          <ISend width={17} height={17} />
        </button>
      </form>
      <div className="asst-foot">AI assistant, so it can be wrong. The listing is the final word on price and dates.</div>
    </div>
  );
}
