import { useState, useEffect } from 'react';
import { brand } from '../lib/brand';
import { getPayment, verifyPayment, paymentsMode } from '../backend';
import { Loading } from '../components/Ui';
import { IStore, IClose } from '../components/Icons';
import { SuccessBody } from '../components/SuccessPanel';
import { navigate, Link } from '../lib/router';
import { money } from '../lib/money';

/**
 * Where a hosted checkout drops the customer back. The provider has already
 * told our webhook what happened; this asks the server to confirm rather than
 * believing a query string, because "?status=success" in a URL is worth nothing.
 */
export default function PayReturn() {
  const reference = new URLSearchParams(window.location.search).get('reference') || '';
  const [payment, setPayment] = useState(null);
  const [state, setState] = useState('checking');    // checking | paid | pending | missing

  useEffect(() => {
    document.title = `Payment · ${brand()}`;
    let done = false;

    (async () => {
      if (!reference) { setState('missing'); return; }
      try {
        const { provider } = await paymentsMode();
        if (provider !== 'simulated') await verifyPayment(reference).catch(() => {});
        const row = await getPayment(reference);
        if (done) return;
        setPayment(row);
        setState(!row ? 'missing' : row.status === 'paid' ? 'paid' : 'pending');
      } catch {
        if (!done) setState('missing');
      }
    })();

    return () => { done = true; };
  }, [reference]);

  const back = payment?.kind === 'plan' ? '/dashboard/billing' : '/account/orders';

  return (
    <div className="auth-page">
      <Link to="/" className="mk-logo" style={{ marginBottom: 26 }}>
        <span className="mk-logo-mark"><IStore /></span>{brand()}
      </Link>

      <div className="auth-card" style={{ textAlign: 'center' }}>
        {state === 'checking' && <Loading label="Checking with the payment provider…" />}

        {state === 'paid' && (
          <>
            <SuccessBody
              headline={payment.kind === 'plan' ? 'Your plan is paid' : 'Payment received'}
              amount={money(payment.amount, { currency: payment.currency })}
              amountNote={payment.detail?.method === 'transfer' ? 'paid by bank transfer' : 'paid by card'}
              message={payment.kind === 'plan'
                ? (payment.detail?.save_card ? 'It renews by itself on this card from now on, and we email you a week before each one.' : 'A receipt is on its way to your email.')
                : payment.detail?.intent === 'deposit'
                  ? 'The dealership will be in touch about the balance. A receipt is on its way to your email.'
                  : 'A receipt is on its way to your email.'}
              reference={payment.reference}
            />
            <button className="btn btn-primary btn-block" style={{ marginTop: 18 }} onClick={() => navigate(back)}>
              Continue
            </button>
          </>
        )}

        {state === 'pending' && (
          <>
            <h1 className="auth-h">Still settling</h1>
            <p className="auth-p">
              The provider has not confirmed {payment?.reference} yet. A card usually takes a few seconds; a bank
              transfer can take a minute or two after you send it. You get an email the moment it lands, so there is
              no need to pay again.
            </p>
            <button className="btn btn-ghost btn-block" onClick={() => window.location.reload()}>Check again</button>
          </>
        )}

        {state === 'missing' && (
          <>
            <div className="auth-tick bad"><IClose width={24} height={24} /></div>
            <h1 className="auth-h">We cannot find that payment</h1>
            <p className="auth-p">
              Nothing has been charged for reference {reference || 'this link'}. If money did leave your account,
              send the dealership this page and they can look it up.
            </p>
            <button className="btn btn-primary btn-block" onClick={() => navigate('/')}>Back to {brand()}</button>
          </>
        )}
      </div>
    </div>
  );
}
