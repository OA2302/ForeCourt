import { useState, useEffect } from 'react';
import { Modal, Spinner, toast } from './Ui';
import { ICard, IShield, ICheck } from './Icons';
import { settlePayment, checkoutUrl } from '../backend';
import { money } from '../lib/money';

const PROVIDER_NAME = { paystack: 'Paystack', stripe: 'Stripe', simulated: 'test mode' };

/**
 * The one place money is taken, whichever way the platform is configured.
 *
 * With no provider connected this runs the whole flow against the simulated
 * driver — a real payment row, a real reference, a real settled status, just no
 * card. Connect Paystack or Stripe and the same component hands off to their
 * hosted checkout instead. Nothing that calls it has to know which it got.
 */
export default function PaymentSheet({ payment, provider = 'simulated', title, summary, onPaid, onCancel }) {
  const live = provider !== 'simulated';
  const [busy, setBusy] = useState(live);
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
  const ready = digits.length >= 12 && /^\d{2}\s*\/\s*\d{2}$/.test(card.expiry) && card.cvc.replace(/\D/g, '').length >= 3;

  const pay = async () => {
    if (!ready) { setError('Fill the card fields in and we will take it from there.'); return; }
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

  return (
    <Modal
      title={title || 'Payment'}
      subtitle={summary}
      onClose={busy ? undefined : onCancel}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className="btn btn-primary grow" onClick={pay} disabled={busy}>
            {busy ? <><Spinner size={14} />Authorising…</> : `Pay ${money(payment.amount, { currency: payment.currency })}`}
          </button>
        </>
      }
    >
      <div className="pay-test">
        <IShield />
        <span>
          <strong>Test mode.</strong> No card is charged and nothing is sent to a bank. Connect Paystack or
          Stripe in the platform console and this same screen becomes their real checkout.
        </span>
      </div>

      <div className="pay-card">
        <div className="pay-card-top">
          <ICard />
          <span className="mono">{payment.reference}</span>
        </div>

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
            <input className="input mono" inputMode="numeric" placeholder="123" value={card.cvc} disabled={busy}
              onChange={(e) => set('cvc', e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </div>
        </div>

        <div className="field">
          <label className="label">Name on card</label>
          <input className="input" placeholder="A. Moreau" value={card.name} disabled={busy}
            onChange={(e) => set('name', e.target.value)} />
        </div>

        {error && <span className="err">{error}</span>}

        <div className="pay-total">
          <span><ICheck />Amount</span>
          <strong className="mono">{money(payment.amount, { currency: payment.currency })}</strong>
        </div>
      </div>
    </Modal>
  );
}
