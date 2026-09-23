import { useState, useEffect } from 'react';
import { Modal, Spinner, toast } from './Ui';
import { ICard, IShield, ICheck } from './Icons';
import { settlePayment, checkoutUrl } from '../backend';
import { money } from '../lib/money';

const PROVIDER_NAME = { paystack: 'Paystack', stripe: 'Stripe', simulated: 'test mode' };

// Prefix ranges good enough to tell one network from another — the same
// ranges every checkout page uses to swap the little logo as you type.
const BRANDS = [
  { key: 'amex', label: 'Amex', test: /^3[47]/, len: 15, cvcLen: 4 },
  { key: 'visa', label: 'Visa', test: /^4/, len: 16, cvcLen: 3 },
  { key: 'mastercard', label: 'Mastercard', test: /^(5[1-5]|2[2-7])/, len: 16, cvcLen: 3 },
  { key: 'discover', label: 'Discover', test: /^6(?:011|5)/, len: 16, cvcLen: 3 },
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

const expiryValid = (v) => {
  const m = v.match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!m) return false;
  const month = Number(m[1]);
  if (month < 1 || month > 12) return false;
  const expiry = new Date(2000 + Number(m[2]), month); // first of the month after expiry
  return expiry > new Date();
};

/**
 * The one place money is taken, whichever way the platform is configured.
 *
 * With no provider connected this runs the whole flow against the simulated
 * driver — a real payment row, a real reference, a real settled status, just no
 * card. Connect Paystack or Stripe and the same component hands off to their
 * hosted checkout instead. Nothing that calls it has to know which it got.
 *
 * The simulated form goes through the same two beats a real one does: enter
 * the card, then review what's about to be charged before it actually is —
 * a dealer's own test runs should feel like the thing a customer will use,
 * not a single rushed screen.
 */
export default function PaymentSheet({ payment, provider = 'simulated', title, summary, onPaid, onCancel }) {
  const live = provider !== 'simulated';
  const [busy, setBusy] = useState(live);
  const [step, setStep] = useState('details'); // details → review
  const [card, setCard] = useState({ number: '', expiry: '', cvc: '', name: '' });
  const [error, setError] = useState('');

  // A real provider takes over the whole page; there is nothing to draw but a
  // handover message while the redirect is prepared.
  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    (async () => {
      try {
        const url = await checkoutUrl(payment, `${window.location.origin}/pay/return?reference=${payment.reference}`);
        if (!cancelled) window.location.href = url;
      } catch (err) {
        if (!cancelled) { setError(err.message); setBusy(false); }
      }
    })();
    return () => { cancelled = true; };
  }, [live, payment]);

  const set = (k, v) => setCard((c) => ({ ...c, [k]: v }));

  const digits = card.number.replace(/\D/g, '');
  const brand = brandFor(digits);

  const cardError = () => {
    if (!digits) return 'Card number required';
    if (!luhnValid(digits)) return "That card number doesn't check out";
    if (brand && digits.length !== brand.len) return `${brand.label} numbers are ${brand.len} digits`;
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

  const pay = async () => {
    setError('');
    setBusy(true);
    try {
      const settled = await settlePayment(payment.reference);
      onPaid(settled);
    } catch (err) {
      toast(err.message, 'error');
      setError(err.message);
      setBusy(false);
    }
  };

  if (live) {
    return (
      <Modal title={`Continue to ${PROVIDER_NAME[provider] || provider}`} onClose={onCancel}>
        <div style={{ textAlign: 'center', padding: '18px 0' }}>
          {error ? (
            <>
              <p className="err" style={{ fontSize: 14 }}>{error}</p>
              <button className="btn btn-ghost" style={{ marginTop: 14 }} onClick={onCancel}>Back</button>
            </>
          ) : (
            <>
              <Spinner size={26} />
              <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 14 }}>
                Taking you to {PROVIDER_NAME[provider]} to pay {money(payment.amount, { currency: payment.currency })} securely.
              </p>
            </>
          )}
        </div>
      </Modal>
    );
  }

  const last4 = digits.slice(-4);

  return (
    <Modal
      title={step === 'review' ? 'Review and pay' : (title || 'Payment')}
      subtitle={step === 'review' ? 'Nothing is charged until you confirm.' : summary}
      onClose={busy ? undefined : onCancel}
      footer={step === 'review' ? (
        <>
          <button className="btn btn-ghost" onClick={() => setStep('details')} disabled={busy}>Back</button>
          <button className="btn btn-primary grow" onClick={pay} disabled={busy}>
            {busy ? <><Spinner size={14} />Processing…</> : `Pay ${money(payment.amount, { currency: payment.currency })}`}
          </button>
        </>
      ) : (
        <>
          <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary grow" onClick={goToReview}>Review payment</button>
        </>
      )}
    >
      {step === 'details' ? (
        <>
          <div className="pay-test">
            <IShield />
            <span>
              <strong>Test mode.</strong> No card is charged and nothing is sent to a bank. The security code
              is always <strong className="mono">{TEST_CVC}</strong>. Connect Paystack or Stripe in the platform
              console and this same screen becomes their real checkout.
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
                onChange={(e) => set('number', e.target.value.replace(/[^\d\s]/g, '').replace(/(\d{4})(?=\d)/g, '$1 ').slice(0, 19))}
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
          <div className="pay-review-row">
            <span>Reference</span>
            <span className="mono">{payment.reference}</span>
          </div>

          <div className="pay-total">
            <span><ICheck />Amount</span>
            <strong className="mono">{money(payment.amount, { currency: payment.currency })}</strong>
          </div>

          {error && <span className="err">{error}</span>}
        </div>
      )}
    </Modal>
  );
}
