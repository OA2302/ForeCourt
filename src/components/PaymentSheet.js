import { useState, useEffect } from 'react';
import { Modal, Spinner, toast } from './Ui';
import { ICard, IShield, ICheck, IBank, ICopy } from './Icons';
import {
  settlePayment, checkoutUrl, paymentMethods, transferDetailsFor, markTransferSent, notify,
} from '../backend';
import { money } from '../lib/money';

const PROVIDER_NAME = { paystack: 'Paystack', flutterwave: 'Flutterwave', stripe: 'Stripe', simulated: 'test mode' };

// Prefix ranges good enough to tell one network from another — the same
// ranges every checkout page uses to swap the little logo as you type.
const BRANDS = [
  { key: 'amex', label: 'Amex', test: /^3[47]/, len: 15 },
  { key: 'visa', label: 'Visa', test: /^4/, len: 16 },
  { key: 'mastercard', label: 'Mastercard', test: /^(5[1-5]|2[2-7])/, len: 16 },
  { key: 'verve', label: 'Verve', test: /^(506[01]|507[89]|6500)/, len: 19 },
  { key: 'discover', label: 'Discover', test: /^6(?:011|5)/, len: 16 },
];
const brandFor = (digits) => BRANDS.find((b) => b.test.test(digits)) || null;

// Test mode takes one security code and only one. A dealer trying their own
// checkout should be typing something that could not be a real card's code,
// and anyone exploring a demo showroom needs a number they can be told.
const TEST_CVC = '999';

// The same checksum every card network runs a number through — real enough
// to reject a typo, and every well-known test card number happens to pass it.
const luhnValid = (digits) => {
  if (digits.length < 12) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
};

const expiryParts = (v) => {
  const m = String(v || '').match(/^(\d{2})\s*\/\s*(\d{2})$/);
  return m ? { month: Number(m[1]), year: 2000 + Number(m[2]) } : null;
};
const expiryValid = (v) => {
  const e = expiryParts(v);
  if (!e || e.month < 1 || e.month > 12) return false;
  return new Date(e.year, e.month) > new Date(); // first of the month after expiry
};

const copy = async (text, what) => {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`, 'success'); }
  catch { toast(`Could not copy. The ${what.toLowerCase()} is ${text}`, 'info'); }
};

/**
 * The one place money is taken, whichever way the platform is configured.
 *
 * It starts by asking how: a card, a bank transfer confirmed by the provider,
 * or, where a dealership has set it up, a transfer straight to them. Which of
 * those are on offer is decided by the account the money would go into, not
 * by the browser: Paystack's transfer and card both stop at 10,000,000, so a
 * bigger payment only offers the direct transfer.
 *
 * With no provider connected this runs the whole flow against the simulated
 * driver: a real payment row, a real reference, a real settled status, just
 * no card and no bank. Connect Paystack or Flutterwave and card and transfer
 * hand off to their hosted pages instead. Nothing that calls it has to know.
 *
 * `renewable` is a plan payment, where paying by card can keep the card so
 * the plan renews itself. `direct` is { kind, subjectId, dealerName } for an
 * order or a hire, which may offer the dealership's own account.
 */
export default function PaymentSheet({
  payment, provider = 'simulated', title, summary, onPaid, onCancel,
  renewable = false, direct = null, onTransferSent,
}) {
  const live = provider !== 'simulated';
  const owed = money(payment.amount, { currency: payment.currency });
  const [methods, setMethods] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [method, setMethod] = useState(null);           // card | transfer | direct
  const [step, setStep] = useState('details');          // simulated card: details → review
  const [card, setCard] = useState({ number: '', expiry: '', cvc: '', name: '' });
  const [saveCard, setSaveCard] = useState(renewable);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // The two values, not the object: callers pass `direct` inline, so it is a
  // new object every render and would have this fetch over and over.
  const directKind = direct?.kind;
  const directId = direct?.subjectId;
  useEffect(() => {
    let gone = false;
    (async () => {
      const [m, a] = await Promise.all([
        live ? paymentMethods(payment.reference).catch(() => ({ card: true, transfer: false })) : Promise.resolve({ card: true, transfer: true }),
        directKind && directId ? transferDetailsFor(directKind, directId).catch(() => null) : Promise.resolve(null),
      ]);
      if (gone) return;
      setMethods(m);
      setAccount(a);
      // One way to pay is no choice at all: go straight to it.
      const ways = [m.card && 'card', m.transfer && 'transfer', a && 'direct'].filter(Boolean);
      if (ways.length === 1) setMethod(ways[0]);
      setLoading(false);
    })();
    return () => { gone = true; };
  }, [live, payment.reference, directKind, directId]);

  const set = (k, v) => setCard((c) => ({ ...c, [k]: v }));
  const digits = card.number.replace(/\D/g, '');
  const brand = brandFor(digits);
  const last4 = digits.slice(-4);

  const cardError = () => {
    if (!digits) return 'Card number required';
    if (!luhnValid(digits)) return "That card number doesn't check out";
    if (brand && brand.key !== 'verve' && digits.length !== brand.len) return `${brand.label} numbers are ${brand.len} digits`;
    if (!card.expiry) return 'Expiry required';
    if (!expiryValid(card.expiry)) return 'That card has expired, or the date is not valid';
    if (card.cvc !== TEST_CVC) return `In test mode the security code is ${TEST_CVC}`;
    if (!card.name.trim()) return 'Name on the card, please';
    return '';
  };

  const goToReview = () => {
    const msg = cardError();
    if (msg) { setError(msg); return; }
    setError('');
    setStep('review');
  };

  /** Test mode: settle it here, keeping the card if the plan should renew on it. */
  const settle = async (withCard) => {
    setError('');
    setBusy(true);
    try {
      const e = expiryParts(card.expiry);
      const kept = withCard && renewable && saveCard
        ? { brand: brand?.label || 'Card', last4, exp_month: e?.month, exp_year: e?.year }
        : null;
      const settled = await settlePayment(payment.reference, kept);
      // Live, the payments function sends the receipt when it settles; in
      // test mode nothing on the server saw it happen, so this asks.
      notify({ type: 'receipt', reference: payment.reference });
      onPaid({ ...settled, cardKept: Boolean(kept), method: withCard ? 'card' : 'transfer' });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  /** Live: off to the provider's own page, card or transfer. */
  const handOff = async () => {
    setError('');
    setBusy(true);
    try {
      const url = await checkoutUrl(payment, `${window.location.origin}/pay/return?reference=${payment.reference}`,
        method, renewable && method === 'card' && saveCard);
      window.location.href = url;
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const sentIt = async () => {
    setError('');
    setBusy(true);
    try {
      await markTransferSent(direct.kind, direct.subjectId);
      notify({ type: 'transfer_sent', kind: direct.kind, subjectId: direct.subjectId });
      onTransferSent?.({ amount: payment.amount, currency: payment.currency, account });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const back = () => { setError(''); setStep('details'); setMethod(null); };
  const choices = methods ? [methods.card && 'card', methods.transfer && 'transfer', account && 'direct'].filter(Boolean) : [];
  const canGoBack = choices.length > 1;

  // ── Loading ──────────────────────────────────────────────
  if (loading) {
    return (
      <Modal title={title || 'Payment'} subtitle={summary} onClose={onCancel}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '28px 0' }}><Spinner size={24} /></div>
      </Modal>
    );
  }

  // ── Nothing can take it ──────────────────────────────────
  if (choices.length === 0) {
    return (
      <Modal title={title || 'Payment'} onClose={onCancel}
        footer={<button type="button" className="btn btn-primary btn-block" onClick={onCancel}>Close</button>}>
        <div className="pay-note">
          <IBank />
          <span>
            {owed} is more than can be paid online in one go. {direct?.dealerName || 'The dealership'} can take it by bank
            transfer: ask them for their account details, and only use details you get from them directly.
          </span>
        </div>
      </Modal>
    );
  }

  // ── How do you want to pay? ──────────────────────────────
  if (!method) {
    const option = (id, icon, name, note) => (
      <button type="button" className="pay-way" key={id} onClick={() => { setError(''); setMethod(id); }}>
        <span className="pay-way-ic">{icon}</span>
        <span className="pay-way-txt"><strong>{name}</strong><span>{note}</span></span>
      </button>
    );
    return (
      <Modal title={title || 'Payment'} subtitle={summary} onClose={onCancel}
        footer={<button type="button" className="btn btn-ghost btn-block" onClick={onCancel}>Cancel</button>}>
        <div className="pay-owed"><span>To pay</span><strong className="mono">{owed}</strong></div>
        <div className="pay-ways">
          {methods.card && option('card', <ICard />, 'Card',
            renewable ? 'Your plan can then renew itself on it.' : live ? `On ${PROVIDER_NAME[provider]}'s secure page.` : 'Test mode: no card is charged.')}
          {methods.transfer && option('transfer', <IBank />, 'Bank transfer',
            'Pay into a one-time account number from your banking app. Confirmed automatically, usually within a minute.')}
          {account && option('direct', <IBank />, `Transfer to ${direct.dealerName}`,
            `From your bank straight to theirs, for any amount. ${direct.dealerName} confirms it when it arrives.`)}
        </div>
      </Modal>
    );
  }

  // ── Straight to the dealership ───────────────────────────
  if (method === 'direct') {
    return (
      <Modal
        title={`Pay ${direct.dealerName} by transfer`}
        subtitle="Send it from your own banking app, then tell us."
        onClose={busy ? undefined : onCancel}
        footer={(
          <>
            {canGoBack && <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
            <button type="button" className="btn btn-primary grow" onClick={sentIt} disabled={busy}>
              {busy ? <><Spinner size={14} />Telling them…</> : 'I’ve sent it'}
            </button>
          </>
        )}
      >
        <div className="pay-owed"><span>Send exactly</span><strong className="mono">{owed}</strong></div>
        <div className="xfer">
          <div className="xfer-row"><span>Bank</span><strong>{account.bankName}</strong></div>
          <div className="xfer-row">
            <span>Account number</span>
            <strong className="mono">{account.accountNumber}</strong>
            <button type="button" className="mini" onClick={() => copy(account.accountNumber, 'Account number')} title="Copy"><ICopy /></button>
          </div>
          <div className="xfer-row">
            <span>Account name</span>
            <strong>{account.accountName}</strong>
          </div>
          <div className="xfer-row">
            <span>Narration</span>
            <strong className="mono">{account.reference}</strong>
            <button type="button" className="mini" onClick={() => copy(account.reference, 'Reference')} title="Copy"><ICopy /></button>
          </div>
          <p className={`xfer-check ${account.verified ? 'ok' : ''}`}>
            {account.verified
              ? <><ICheck />The account name was confirmed with the bank. Your banking app should show the same name before you send.</>
              : <>Your banking app shows the account name before you send. Only send if it matches <strong>{account.accountName}</strong>.</>}
          </p>
        </div>
        <div className="pay-note">
          <IShield />
          <span>
            Only ever send to the account on this page. {direct.dealerName} will not give you different details by phone,
            WhatsApp or email. If anyone does, do not pay, and call {direct.dealerName} on the number on their storefront.
          </span>
        </div>
        {error && <span className="err">{error}</span>}
      </Modal>
    );
  }

  // ── Live: the provider's own page ────────────────────────
  if (live) {
    const onTransfer = method === 'transfer';
    return (
      <Modal
        title={title || 'Payment'}
        subtitle={summary}
        onClose={busy ? undefined : onCancel}
        footer={(
          <>
            {canGoBack && <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
            <button type="button" className="btn btn-primary grow" onClick={handOff} disabled={busy}>
              {busy ? <><Spinner size={14} />Opening {PROVIDER_NAME[methods.provider] || 'checkout'}…</>
                : `Continue to ${PROVIDER_NAME[methods.provider] || 'checkout'}`}
            </button>
          </>
        )}
      >
        <div className="pay-owed"><span>{onTransfer ? 'By bank transfer' : 'By card'}</span><strong className="mono">{owed}</strong></div>
        <p className="pay-lede">
          {onTransfer
            ? `${PROVIDER_NAME[methods.provider]} gives you an account number that works for this payment only. Send exactly ${owed} to it from your banking app, and it confirms by itself, usually within a minute.`
            : `You will enter your card on ${PROVIDER_NAME[methods.provider]}'s own secure page. ${PROVIDER_NAME[methods.provider]} never shares the card number with us.`}
        </p>
        {renewable && (onTransfer
          ? <p className="hint">A transfer cannot renew by itself. We will email you a week before your plan runs out, so you can pay again.</p>
          : <RenewChoice on={saveCard} onChange={setSaveCard} />)}
        {error && <span className="err">{error}</span>}
      </Modal>
    );
  }

  // ── Test mode: a transfer ────────────────────────────────
  if (method === 'transfer') {
    return (
      <Modal
        title={title || 'Payment'}
        subtitle={summary}
        onClose={busy ? undefined : onCancel}
        footer={(
          <>
            {canGoBack && <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
            <button type="button" className="btn btn-primary grow" onClick={() => settle(false)} disabled={busy}>
              {busy ? <><Spinner size={14} />Checking…</> : 'I’ve made the transfer'}
            </button>
          </>
        )}
      >
        <div className="pay-test">
          <IShield />
          <span>
            <strong>Test mode.</strong> This account is made up and no money moves. Live, Paystack or Flutterwave shows a
            real one-time account here, and confirms the payment the moment it lands.
          </span>
        </div>
        <div className="pay-owed"><span>Send exactly</span><strong className="mono">{owed}</strong></div>
        <div className="xfer">
          <div className="xfer-row"><span>Bank</span><strong>Test Bank</strong></div>
          <div className="xfer-row"><span>Account number</span><strong className="mono">0000000000</strong></div>
          <div className="xfer-row"><span>Account name</span><strong>TEST CHECKOUT</strong></div>
        </div>
        {renewable && <p className="hint" style={{ marginTop: 12 }}>A transfer cannot renew by itself. We will email you a week before your plan runs out.</p>}
        {error && <span className="err">{error}</span>}
      </Modal>
    );
  }

  // ── Test mode: a card ────────────────────────────────────
  return (
    <Modal
      title={step === 'review' ? 'Review and pay' : (title || 'Payment')}
      subtitle={step === 'review' ? 'Nothing is charged until you confirm.' : summary}
      onClose={busy ? undefined : onCancel}
      footer={step === 'review' ? (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => setStep('details')} disabled={busy}>Back</button>
          <button type="button" className="btn btn-primary grow" onClick={() => settle(true)} disabled={busy}>
            {busy ? <><Spinner size={14} />Processing…</> : `Pay ${owed}`}
          </button>
        </>
      ) : (
        <>
          {canGoBack
            ? <button type="button" className="btn btn-ghost" onClick={back}>Back</button>
            : <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
          <button type="button" className="btn btn-primary grow" onClick={goToReview}>Review payment</button>
        </>
      )}
    >
      {step === 'details' ? (
        <>
          <div className="pay-test">
            <IShield />
            <span>
              <strong>Test mode.</strong> No card is charged and nothing is sent to a bank. The security code
              is always <strong className="mono">{TEST_CVC}</strong>
              {renewable && <>, and a card ending <strong className="mono">0002</strong> is declined when the plan renews, to see what that looks like</>}.
            </span>
          </div>

          <div className={`card-visual${brand ? ` ${brand.key}` : ''}`}>
            <div className="card-visual-row">
              <span className="card-visual-chip" />
              <span className="card-visual-brand">{brand?.label || ''}</span>
            </div>
            <div className="card-visual-number mono">
              {card.number || '•••• •••• •••• ••••'}
            </div>
            <div className="card-visual-row card-visual-bottom">
              <span className="card-visual-name">{card.name.trim() || 'YOUR NAME'}</span>
              <span className="mono">{card.expiry || 'MM / YY'}</span>
            </div>
          </div>

          <div className="pay-card">
            <div className="field">
              <label className="label">Card number</label>
              <input
                className="input mono" inputMode="numeric" placeholder="4242 4242 4242 4242"
                value={card.number} disabled={busy}
                onChange={(e) => set('number', e.target.value.replace(/[^\d\s]/g, '').replace(/(\d{4})(?=\d)/g, '$1 ').slice(0, 23))}
              />
            </div>

            <div className="pay-row">
              <div className="field">
                <label className="label">Expiry</label>
                <input className="input mono" placeholder="04 / 29" value={card.expiry} disabled={busy}
                  onChange={(e) => set('expiry', e.target.value.slice(0, 7))} />
              </div>
              <div className="field">
                <label className="label">CVC</label>
                <input className="input mono" inputMode="numeric" placeholder={TEST_CVC} value={card.cvc} disabled={busy}
                  onChange={(e) => set('cvc', e.target.value.replace(/\D/g, '').slice(0, 4))} />
                <span className="hint">Always {TEST_CVC} here.</span>
              </div>
            </div>

            <div className="field">
              <label className="label">Name on card</label>
              <input className="input" placeholder="A. Moreau" value={card.name} disabled={busy}
                onChange={(e) => set('name', e.target.value)} />
            </div>

            {renewable && <RenewChoice on={saveCard} onChange={setSaveCard} />}
            {error && <span className="err">{error}</span>}
          </div>
        </>
      ) : (
        <div className="pay-card">
          <div className="pay-card-top">
            <ICard />
            <span>{brand?.label || 'Card'} ending {last4}</span>
          </div>

          <div className="pay-review-row">
            <span>Name on card</span>
            <span>{card.name.trim()}</span>
          </div>
          <div className="pay-review-row">
            <span>Expires</span>
            <span className="mono">{card.expiry}</span>
          </div>
          {renewable && (
            <div className="pay-review-row">
              <span>Renews on this card</span>
              <span>{saveCard ? 'Yes' : 'No'}</span>
            </div>
          )}
          <div className="pay-review-row">
            <span>Reference</span>
            <span className="mono">{payment.reference}</span>
          </div>

          <div className="pay-total">
            <span><ICheck />Amount</span>
            <strong className="mono">{owed}</strong>
          </div>

          {error && <span className="err">{error}</span>}
        </div>
      )}
    </Modal>
  );
}

/** Keep this card to renew the plan on, said with what it means. */
function RenewChoice({ on, onChange }) {
  return (
    <label className="pay-renew">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <strong>Renew automatically with this card</strong>
        <span>We charge it on each renewal date and email you a week before. Take it off any time in Plan &amp; billing.</span>
      </span>
    </label>
  );
}
