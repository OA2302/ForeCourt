import { Modal } from './Ui';
import { ICheck, IClock } from './Icons';

/**
 * The screen that says a payment went through, or is on its way.
 *
 * A toast is gone in four seconds and easy to miss on a phone, which is the
 * wrong way to tell someone their money arrived. This stays until they close
 * it, says how much and for what, and gives them a reference to quote.
 *
 * `tone` is "paid" when the money has arrived, and "waiting" when it has been
 * sent but somebody still has to see it land, a bank transfer the dealership
 * confirms by hand. The two look different on purpose, so nobody mistakes
 * "sent" for "received".
 *
 * Used by the storefront checkout, the customer's account, the dealer's plan
 * and billing page, and the page a hosted checkout returns to.
 */
export default function SuccessPanel({
  title, headline, amount, amountNote, message, note, facts = [], reference, tone = 'paid',
  action = 'Done', onClose, children,
}) {
  const waiting = tone === 'waiting';
  return (
    <Modal
      title={title || (waiting ? 'Sent' : 'Payment received')}
      onClose={onClose}
      footer={<button type="button" className="btn btn-primary btn-block" onClick={onClose}>{action}</button>}
    >
      <SuccessBody
        headline={headline} amount={amount} amountNote={amountNote} message={message} note={note}
        facts={facts} reference={reference} waiting={waiting}
      >
        {children}
      </SuccessBody>
    </Modal>
  );
}

/** The same layout without the modal around it, for a full page. */
export function SuccessBody({ headline, amount, amountNote, message, note, facts = [], reference, waiting = false, children }) {
  return (
    <div className={`success${waiting ? ' waiting' : ''}`} role="status">
      <div className="success-mark">{waiting ? <IClock width={30} height={30} /> : <ICheck width={30} height={30} />}</div>
      <h3 className="success-h">{headline}</h3>

      {amount && (
        <div className="success-amount mono">
          {amount}
          {amountNote && <small>{amountNote}</small>}
        </div>
      )}

      {message && <p className="success-p">{message}</p>}

      {note && (
        <div className="success-note">
          <strong>{note.from}</strong>
          <span>{note.text}</span>
        </div>
      )}

      {facts.filter(Boolean).length > 0 && (
        <ul className="success-facts">
          {facts.filter(Boolean).map((f, i) => (
            <li key={i}>{waiting ? <IClock /> : <ICheck />}<span>{f}</span></li>
          ))}
        </ul>
      )}

      {children}

      {reference && <div className="pill pill-grey mono success-ref">Reference {reference}</div>}
    </div>
  );
}
