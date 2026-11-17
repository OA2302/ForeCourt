import { useState, useEffect, useRef, useId, useCallback } from 'react';
import { Modal, Spinner, toast } from './Ui';
import { ICard, IShield, ICheck, IBank, ICopy } from './Icons';
import {
  settlePayment, checkoutUrl, paymentMethods, transferDetailsFor, markTransferSent, notify,
  inlineCheckout, startTransfer, paymentState, verifyPayment, getPayment,
} from '../backend';
import { money } from '../lib/money';
import { brand as platformName } from '../lib/brand';
import { openFlutterwaveCard } from '../lib/flutterwaveInline';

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

/** An amount as a banking app wants it typed: digits, no symbol, no commas. */
const plainAmount = (n) => Number(n).toFixed(2).replace(/\.00$/, '');

/** A copy button big enough to tap, and named for what it copies. */
const CopyButton = ({ text, what }) => (
  <button type="button" className="mini" onClick={() => copy(text, what)} aria-label={`Copy ${what.toLowerCase()}`}>
    <ICopy />
  </button>
);

/** A problem with the payment, said where it can't be missed, with a way on. */
const PayError = ({ message, onRetry, retryLabel = 'Try again' }) => (
  <div className="pay-error" role="alert">
    <span>{message}</span>
    {onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>{retryLabel}</button>}
  </div>
);

/** The paid payment, read back so the screen after this shows real numbers. */
async function paidRow(payment, method) {
  const row = await getPayment(payment.reference).catch(() => null);
  return { ...(row || payment), status: 'paid', method };
}

/**
 * The one place money is taken, whichever way the platform is configured.
 *
 * It starts by asking how: a bank transfer, a card, or, where a dealership has
 * set it up, a transfer straight to them. Which of those are on offer is
 * decided by the account the money would go into, not by the browser.
 *
 * Through Flutterwave, nothing leaves Forecourt: a transfer gets a one-time
 * account shown right here that confirms by itself, and a card opens in
 * Flutterwave's popup over this page (the bank's one-time code is asked for
 * inside it). Through Paystack, card and transfer still go to its page.
 *
 * With no provider connected this runs the whole flow against the simulated
 * driver: a real payment row, a real reference, a real settled status, just
 * no card and no bank. Nothing that calls it has to know.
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
  const fieldId = useId();
  const [methods, setMethods] = useState(null);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [method, setMethod] = useState(null);           // card | transfer | direct
  const [step, setStep] = useState('details');          // simulated card: details → review
  const [card, setCard] = useState({ number: '', expiry: '', cvc: '', name: '' });
  const [saveCard, setSaveCard] = useState(renewable);
  const [busy, setBusy] = useState(false);
  const [cardStage, setCardStage] = useState('ready');  // live card: ready → popup → confirming → slow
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
      const ways = [m.transfer && 'transfer', m.card && 'card', a && 'direct'].filter(Boolean);
      if (ways.length === 1) setMethod(ways[0]);
      setLoading(false);
    })();
    return () => { gone = true; };
  }, [live, payment.reference, directKind, directId]);

  const inline = methods?.inline || { transfer: false, card: false };
  const providerName = PROVIDER_NAME[methods?.provider] || 'checkout';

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

  /** Live, without a popup: off to the provider's own page. */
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

  /**
   * Live card through Flutterwave's popup, over this page. When the popup
   * says it's done, the server asks Flutterwave itself before anything
   * counts; a bank can take a few seconds to confirm, so it asks a few times.
   */
  const payByCardHere = async () => {
    setError('');
    setBusy(true);
    try {
      const answer = await inlineCheckout(payment, renewable && saveCard);
      if (answer.url) { window.location.href = answer.url; return; }   // no popup for this account
      setCardStage('popup');
      let completed;
      try {
        ({ completed } = await openFlutterwaveCard(answer.inline));
      } catch (loadErr) {
        // The popup couldn't load (a blocked script, a bad connection): the
        // provider's own page still works.
        setCardStage('ready');
        setError(`${loadErr.message} Opening Flutterwave's own page instead…`);
        const url = await checkoutUrl(payment, `${window.location.origin}/pay/return?reference=${payment.reference}`, 'card', renewable && saveCard);
        window.location.href = url;
        return;
      }
      setCardStage('confirming');
      for (let i = 0; i < (completed ? 8 : 1); i++) {
        const r = await verifyPayment(payment.reference).catch(() => null);
        if (r?.status === 'paid') { onPaid(await paidRow(payment, 'card')); return; }
        if (completed) await new Promise((res) => setTimeout(res, 3000));
      }
      if (completed) { setCardStage('slow'); setBusy(false); return; }
      setCardStage('ready');
      setError("The payment wasn't finished, so nothing was taken. Try again, or pay another way.");
      setBusy(false);
    } catch (err) {
      setCardStage('ready');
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

  const back = () => { setError(''); setStep('details'); setCardStage('ready'); setMethod(null); };
  const choices = methods ? [methods.transfer && 'transfer', methods.card && 'card', account && 'direct'].filter(Boolean) : [];
  const canGoBack = choices.length > 1;

  // ── Loading ──────────────────────────────────────────────
  if (loading) {
    return (
      <Modal title={title || 'Payment'} subtitle={summary} onClose={onCancel}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '28px 0' }} role="status" aria-label="Loading payment options">
          <Spinner size={24} />
        </div>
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
    const option = (id, icon, name, note, tag) => (
      <button type="button" className="pay-way" key={id} onClick={() => { setError(''); setMethod(id); }}>
        <span className="pay-way-ic">{icon}</span>
        <span className="pay-way-txt">
          <strong>{name}{tag && <em className="pay-tag">{tag}</em>}</strong>
          <span>{note}</span>
        </span>
      </button>
    );
    return (
      <Modal title={title || 'Payment'} subtitle={summary} onClose={onCancel}
        footer={<button type="button" className="btn btn-ghost btn-block" onClick={onCancel}>Cancel</button>}>
        <div className="pay-owed"><span>To pay</span><strong className="mono">{owed}</strong></div>
        <div className="pay-ways" role="group" aria-label="How do you want to pay?">
          {methods.transfer && option('transfer', <IBank />, 'Bank transfer',
            live && inline.transfer
              ? 'You stay on this page. We show you an account number to send to from your banking app, and check for your payment.'
              : 'Pay into a one-time account number from your banking app. Confirmed automatically, usually within a minute.',
            live && inline.transfer ? 'No redirect' : null)}
          {methods.card && option('card', <ICard />, 'Card',
            renewable ? 'Your plan can then renew itself on it.'
              : !live ? 'Test mode: no card is charged.'
                : inline.card ? 'In a secure Flutterwave window over this page.'
                  : `On ${providerName}'s secure page.`)}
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
            <strong className="mono xfer-big">{account.accountNumber}</strong>
            <CopyButton text={account.accountNumber} what="Account number" />
          </div>
          <div className="xfer-row">
            <span>Account name</span>
            <strong>{account.accountName}</strong>
          </div>
          <div className="xfer-row">
            <span>Amount</span>
            <strong className="mono">{owed}</strong>
            <CopyButton text={plainAmount(payment.amount)} what="Amount" />
          </div>
          <div className="xfer-row">
            <span>Narration</span>
            <strong className="mono">{account.reference}</strong>
            <CopyButton text={account.reference} what="Reference" />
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
        {error && <PayError message={error} />}
      </Modal>
    );
  }

  // ── Live transfer, on this page ──────────────────────────
  if (live && method === 'transfer' && inline.transfer) {
    return (
      <TransferHere
        payment={payment} owed={owed} title={title}
        renewable={renewable} canGoBack={canGoBack} onBack={back}
        canCard={Boolean(methods.card)} onCard={() => { setError(''); setMethod('card'); }}
        onPaid={onPaid} onCancel={onCancel}
      />
    );
  }

  // ── Live card ────────────────────────────────────────────
  if (live && method === 'card') {
    const working = cardStage === 'popup' || cardStage === 'confirming';
    return (
      <Modal
        title={title || 'Payment'}
        subtitle={summary}
        onClose={working ? undefined : onCancel}
        closeOnBackdrop={!working}
        footer={cardStage === 'slow' ? (
          <button type="button" className="btn btn-primary btn-block" onClick={onCancel}>Close</button>
        ) : (
          <>
            {canGoBack && <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
            <button type="button" className="btn btn-primary grow" onClick={inline.card ? payByCardHere : handOff} disabled={busy}>
              {cardStage === 'confirming' ? <><Spinner size={14} />Confirming with your bank…</>
                : busy ? <><Spinner size={14} />Opening…</>
                  : inline.card ? `Pay ${owed} by card` : `Continue to ${providerName}`}
            </button>
          </>
        )}
      >
        <div className="pay-owed"><span>By card</span><strong className="mono">{owed}</strong></div>
        {cardStage === 'slow' ? (
          <div className="pay-note" role="status">
            <IShield />
            <span>
              We haven't had confirmation from your bank yet. Please don't pay again yet. If the payment went
              through, it will show in your account and we'll email your receipt. If you're unsure, keep your bank's
              message and contact us with the reference {payment.reference}.
            </span>
          </div>
        ) : (
          <>
            <p className="pay-lede">
              {inline.card
                ? 'You enter your card in a secure Flutterwave window over this page.'
                : `You enter your card on ${providerName}'s secure page, then come back here.`}{' '}
              Your bank may ask you to confirm the payment, for example with a code sent to your phone. That is the bank's
              own check.
            </p>
            <div className="pay-note" style={{ marginTop: 0, marginBottom: 12 }}>
              <IShield />
              <span>{platformName()} never sees your card number or any code.</span>
            </div>
            {renewable && <RenewChoice on={saveCard} onChange={setSaveCard} disabled={busy} />}
          </>
        )}
        <div aria-live="polite" className="sr-only">
          {cardStage === 'popup' ? 'Card window open.' : cardStage === 'confirming' ? 'Confirming your payment with your bank.' : ''}
        </div>
        {error && <PayError message={error} />}
      </Modal>
    );
  }

  // ── Live transfer through the provider's page (Paystack) ─
  if (live) {
    return (
      <Modal
        title={title || 'Payment'}
        subtitle={summary}
        onClose={busy ? undefined : onCancel}
        footer={(
          <>
            {canGoBack && <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}>Back</button>}
            <button type="button" className="btn btn-primary grow" onClick={handOff} disabled={busy}>
              {busy ? <><Spinner size={14} />Opening {providerName}…</> : `Continue to ${providerName}`}
            </button>
          </>
        )}
      >
        <div className="pay-owed"><span>By bank transfer</span><strong className="mono">{owed}</strong></div>
        <p className="pay-lede">
          {providerName} gives you an account number that works for this payment only. Send exactly {owed} to it from
          your banking app, and it confirms by itself, usually within a minute.
        </p>
        {renewable && <p className="hint">A transfer cannot renew by itself. We will email you a week before your plan runs out, so you can pay again.</p>}
        {error && <PayError message={error} />}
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
            <strong>Test mode.</strong> This account is made up and no money moves. Live, Flutterwave shows a real
            one-time account right here and confirms the payment by itself the moment it lands.
          </span>
        </div>
        <div className="pay-owed"><span>Send exactly</span><strong className="mono">{owed}</strong></div>
        <div className="xfer">
          <div className="xfer-row"><span>Bank</span><strong>Test Bank</strong></div>
          <div className="xfer-row"><span>Account number</span><strong className="mono xfer-big">0000000000</strong></div>
          <div className="xfer-row"><span>Account name</span><strong>TEST CHECKOUT</strong></div>
          <div className="xfer-row">
            <span>Amount</span>
            <strong className="mono">{owed}</strong>
            <CopyButton text={plainAmount(payment.amount)} what="Amount" />
          </div>
        </div>
        {renewable && <p className="hint" style={{ marginTop: 12 }}>A transfer cannot renew by itself. We will email you a week before your plan runs out.</p>}
        {error && <PayError message={error} />}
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

          <div className={`card-visual${brand ? ` ${brand.key}` : ''}`} aria-hidden="true">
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
              <label className="label" htmlFor={`${fieldId}-number`}>Card number</label>
              <input
                id={`${fieldId}-number`} className="input mono" inputMode="numeric" autoComplete="cc-number"
                placeholder="4242 4242 4242 4242" value={card.number} disabled={busy}
                onChange={(e) => set('number', e.target.value.replace(/[^\d\s]/g, '').replace(/(\d{4})(?=\d)/g, '$1 ').slice(0, 23))}
              />
            </div>

            <div className="pay-row">
              <div className="field">
                <label className="label" htmlFor={`${fieldId}-expiry`}>Expiry</label>
                <input id={`${fieldId}-expiry`} className="input mono" inputMode="numeric" autoComplete="cc-exp"
                  placeholder="04 / 29" value={card.expiry} disabled={busy}
                  onChange={(e) => set('expiry', e.target.value.slice(0, 7))} />
              </div>
              <div className="field">
                <label className="label" htmlFor={`${fieldId}-cvc`}>CVC</label>
                <input id={`${fieldId}-cvc`} className="input mono" inputMode="numeric" autoComplete="cc-csc"
                  placeholder={TEST_CVC} value={card.cvc} disabled={busy} aria-describedby={`${fieldId}-cvc-hint`}
                  onChange={(e) => set('cvc', e.target.value.replace(/\D/g, '').slice(0, 4))} />
                <span className="hint" id={`${fieldId}-cvc-hint`}>Always {TEST_CVC} here.</span>
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor={`${fieldId}-name`}>Name on card</label>
              <input id={`${fieldId}-name`} className="input" autoComplete="cc-name" placeholder="A. Moreau"
                value={card.name} disabled={busy} onChange={(e) => set('name', e.target.value)} />
            </div>

            {renewable && <RenewChoice on={saveCard} onChange={setSaveCard} />}
            {error && <PayError message={error} />}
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

          {error && <PayError message={error} />}
        </div>
      )}
    </Modal>
  );
}

const two = (n) => String(n).padStart(2, '0');
const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

/**
 * A live bank transfer that never leaves Forecourt. The server asks
 * Flutterwave for a one-time account and keeps it against the payment, so
 * closing and reopening this shows the same account. Then it waits: the
 * database is asked every few seconds (the webhook settles it there), and
 * Flutterwave itself once a minute in case a webhook went missing.
 *
 * States: creating → waiting → (paid | expired | failed). After expiry it
 * keeps listening, since money sent just before the end can land late.
 */
function TransferHere({ payment, owed, title, renewable, canGoBack, onBack, canCard, onCard, onPaid, onCancel }) {
  const [state, setState] = useState('creating');   // creating | waiting | expired | failed | paid
  const [account, setAccount] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const done = useRef(false);
  const started = useRef(false);
  // Callers pass onPaid inline, so it is new on every render of the page
  // around this. Read through a ref, so nothing here re-runs because of it:
  // asking for the account again on each render would use up the limit.
  const latest = useRef({ payment, onPaid });
  latest.current = { payment, onPaid };
  const reference = payment.reference;

  const finish = useCallback(async () => {
    if (done.current) return;
    done.current = true;
    setState('paid');
    const { payment: p, onPaid: paid } = latest.current;
    paid(await paidRow(p, 'transfer'));
  }, []);

  const open = useCallback(async (fresh = false) => {
    setError('');
    setBusy(true);
    if (!fresh) setState('creating');
    try {
      const r = await startTransfer(reference, fresh);
      if (r?.status === 'paid') { await finish(); return; }
      setAccount(r.account);
      setNow(Date.now());
      setState('waiting');
    } catch (err) {
      setError(err.message);
      setState('failed');
    }
    setBusy(false);
  }, [reference, finish]);

  // Once per sheet, even where React runs effects twice in development.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    open(false);
  }, [open]);

  // The countdown, and the account running out: only when Flutterwave itself
  // said when the account closes. If it didn't, we show no clock rather than
  // guess one, since a wrong clock could make someone send money too late or
  // think it's too late when it isn't.
  const hasExpiry = Boolean(account?.expiresAt);
  const left = hasExpiry ? Date.parse(account.expiresAt) - now : 0;
  useEffect(() => {
    if (!hasExpiry) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [hasExpiry]);
  useEffect(() => {
    if (state === 'waiting' && hasExpiry && left <= 0) setState('expired');
  }, [state, hasExpiry, left]);

  // Listening for the money, while there is an account to send to.
  useEffect(() => {
    if (!account || !['waiting', 'expired'].includes(state)) return undefined;
    let stop = false;
    let ticks = 0;
    const t = setInterval(async () => {
      ticks += 1;
      const quick = await paymentState(reference).catch(() => null);
      if (stop) return;
      if (quick?.status === 'paid') { finish(); return; }
      if (ticks % 15 === 0) {                       // about once a minute
        const slow = await verifyPayment(reference).catch(() => null);
        if (!stop && slow?.status === 'paid') finish();
      }
    }, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [account, state, reference, finish]);

  const minutesLeft = Math.max(0, Math.ceil(left / 60000));
  const footer = state === 'failed' ? (
    <>
      {canGoBack && <button type="button" className="btn btn-ghost" onClick={onBack}>Pay another way</button>}
      <button type="button" className="btn btn-primary grow" onClick={() => open(false)} disabled={busy}>
        {busy ? <><Spinner size={14} />Trying…</> : 'Try again'}
      </button>
    </>
  ) : state === 'expired' ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={onCancel}>Close</button>
      <button type="button" className="btn btn-primary grow" onClick={() => open(true)} disabled={busy}>
        {busy ? <><Spinner size={14} />Getting one…</> : 'Get a new account number'}
      </button>
    </>
  ) : (
    <>
      {canGoBack && state === 'waiting' && <button type="button" className="btn btn-ghost" onClick={onBack}>Pay another way</button>}
      <button type="button" className="btn btn-ghost grow" onClick={onCancel} disabled={state === 'creating' || state === 'paid'}>Close</button>
    </>
  );

  return (
    <Modal
      title={title ? `${title}: bank transfer` : 'Pay by bank transfer'}
      subtitle="Send it from your banking app. This page checks for your payment."
      onClose={state === 'paid' ? undefined : onCancel}
      closeOnBackdrop={false}
      footer={footer}
    >
      <div className="pay-owed"><span>Send exactly</span><strong className="mono">{owed}</strong></div>

      {state === 'creating' && (
        <div className="xfer-wait" role="status"><Spinner size={18} /><span>Getting your account number…</span></div>
      )}

      {state === 'failed' && (
        <>
          <PayError message={`We couldn't get an account number. Nothing has been taken. ${error}`.trim()} />
          {canCard && (
            <p className="hint" style={{ marginTop: 10 }}>
              Or <button type="button" className="link-btn" onClick={onCard}>pay by card instead</button>.
            </p>
          )}
        </>
      )}

      {state === 'paid' && (
        <div className="xfer-wait ok" role="status"><ICheck /><span>Payment received. {owed} from your transfer.</span></div>
      )}

      {account && ['waiting', 'expired'].includes(state) && (
        <>
          <div className={`xfer${state === 'expired' ? ' xfer-dead' : ''}`}>
            {account.bank && <div className="xfer-row"><span>Bank</span><strong>{account.bank}</strong></div>}
            <div className="xfer-row">
              <span>Account number</span>
              <strong className="mono xfer-big">{account.accountNumber}</strong>
              {state === 'waiting' && <CopyButton text={account.accountNumber} what="Account number" />}
            </div>
            <div className="xfer-row">
              <span>Amount</span>
              <strong className="mono">{money(account.amount || payment.amount, { currency: payment.currency })}</strong>
              {state === 'waiting' && <CopyButton text={plainAmount(account.amount || payment.amount)} what="Amount" />}
            </div>
            <p className="xfer-check">
              Your banking app shows the account name before you send. Only send to the account number on this screen.
            </p>
          </div>

          {state === 'waiting' ? (
            <>
              <div className="xfer-wait" aria-hidden="true">
                <Spinner size={16} />
                <span>
                  Waiting for your transfer.
                  {hasExpiry
                    ? <span className="xfer-time"> This account number is for this payment only and closes in <strong className="mono">{clock(left)}</strong>.</span>
                    : <span className="xfer-time"> This account number is for this payment only. Send it soon after you get it.</span>}
                </span>
              </div>
              <div className="sr-only" aria-live="polite">
                Waiting for your transfer.
                {hasExpiry ? ` The account closes in about ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'}.` : ''}
              </div>
              <p className="hint" style={{ marginTop: 10 }}>
                Send exactly {owed}. If you've already sent it, you can close this: your payment shows in your account
                once it is confirmed, and we email your receipt. If it doesn't, contact us with the reference {payment.reference}.
                {renewable && ' A transfer cannot renew your plan by itself; we email you a week before it runs out.'}
              </p>
            </>
          ) : (
            <PayError
              message={`This account number has closed. Don't send money to it. If you already sent money, keep your bank's receipt and contact us with the reference ${payment.reference}.`}
            />
          )}
          {account.note && state === 'waiting' && <p className="hint">{account.note}</p>}
          {error && state === 'waiting' && <PayError message={error} />}
        </>
      )}
    </Modal>
  );
}

/** Keep this card to renew the plan on, said with what it means. */
function RenewChoice({ on, onChange, disabled = false }) {
  return (
    <label className="pay-renew">
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      <span>
        <strong>Renew automatically with this card</strong>
        <span>We charge it on each renewal date and email you a week before. Take it off any time in Plan &amp; billing.</span>
      </span>
    </label>
  );
}
