import { ICheck, ICard, ITag } from '../components/Icons';
import { date, shortDate, dateTime } from '../lib/format';
import { moneyIn } from '../lib/money';
import { financeQuote } from '../lib/pricing';

const Row = ({ k, v, wide }) => (
  v === null || v === undefined || v === '' || v === false ? null : (
    <div className={`od-row${wide ? ' full' : ''}`}>
      <span className="od-k">{k}</span>
      <span className="od-v">{v}</span>
    </div>
  )
);

/**
 * One order or booking, in full, on its own page.
 *
 * The table can only ever show a summary, which meant the thing a dealer most
 * needs before saying yes — what finance deal this customer is actually
 * asking for, what they're trading in, what they wrote — was invisible. This
 * is everything they filled in, laid out the way you'd read it before
 * agreeing to it.
 */
export default function OrderDetail({ row, kind, dealership, onBack, onNote, children }) {
  const rent = kind === 'rent';
  const money = moneyIn(row.currency || dealership?.currency);

  const total = Number(rent ? row.total : row.amount) || 0;
  const paidSoFar = Number(row.amountPaid || 0);

  // Re-derive the deal from the figures stored on the order, so the dealer
  // reads the same numbers the customer was shown, not today's rate card.
  const fin = row.financeWanted && Number(row.financeDeposit) >= 0 && row.financeTerm
    ? financeQuote({
      price: total,
      deposit: Number(row.financeDeposit) || 0,
      apr: dealership?.financeApr ?? 9.9,
      months: Number(row.financeTerm) || 48,
    })
    : null;

  const intentLabel = {
    enquiry: 'Enquiry, no payment taken',
    deposit: 'Reservation deposit',
    full: 'Paying in full',
    test_drive: 'Test drive request',
  }[row.intent] || row.intent;

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">{row.vehicleName}</div>
          <div className="sec-s">
            {rent ? 'Rental booking' : 'Sales order'} · reference{' '}
            <span className="mono">{(row.id || '').toUpperCase().slice(-8)}</span> · placed {date(row.createdAt)}
          </div>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={onBack}>← Back</button>
      </div>

      <div className="sec-bd">
        <div className="od-grid">
          {/* ── Who ─────────────────────────────────── */}
          <div className="od-block">
            <div className="od-h">Customer</div>
            <Row k="Name" v={row.customerName} />
            <Row k="Email" v={<a className="link-quiet" href={`mailto:${row.customerEmail}`}>{row.customerEmail}</a>} />
            <Row k="Phone" v={row.customerPhone
              ? <a className="link-quiet" href={`tel:${row.customerPhone.replace(/\s+/g, '')}`}>{row.customerPhone}</a>
              : null} />
            <Row k="Account" v={row.customerId ? 'Signed in' : 'Guest'} />
          </div>

          {/* ── What ────────────────────────────────── */}
          <div className="od-block">
            <div className="od-h">{rent ? 'The hire' : 'The order'}</div>
            <Row k="They chose" v={intentLabel} />
            {rent ? (
              <>
                <Row k="Pick-up" v={shortDate(row.from)} />
                <Row k="Back" v={shortDate(row.to)} />
                <Row k="Length" v={`${row.days} day${row.days !== 1 ? 's' : ''}`} />
                <Row k="Hire total" v={<strong className="mono">{money(row.total)}</strong>} />
                <Row k="Deposit held" v={row.depositDue ? money(row.depositDue) : null} />
              </>
            ) : (
              <>
                <Row k="Price" v={<strong className="mono">{money(row.amount)}</strong>} />
                <Row k="Test drive" v={row.testDriveAt ? dateTime(row.testDriveAt) : null} />
              </>
            )}
          </div>

          {/* ── Finance ─────────────────────────────── */}
          {fin && (
            <div className="od-block accent">
              <div className="od-h"><ICard />Finance they asked for</div>
              <Row k="Deposit down" v={<strong className="mono">{money(fin.deposit)}</strong>} />
              <Row k="Amount financed" v={<span className="mono">{money(fin.financed)}</span>} />
              <Row k="Term" v={`${fin.months} months`} />
              <Row k="Monthly" v={<strong className="mono">{money(fin.monthly, { cents: true })}</strong>} />
              <Row k="At APR" v={`${fin.apr}%`} />
              <Row k="Total payable" v={<span className="mono">{money(fin.totalPayable)}</span>} />
              <p className="od-note">
                Their figures from the calculator when they applied. A decision in principle, not an approval.
                Nothing has been sent to a lender.
              </p>
            </div>
          )}

          {/* ── Part exchange ───────────────────────── */}
          {row.pxWanted && (
            <div className="od-block">
              <div className="od-h"><ITag />Part exchange</div>
              <Row k="Registration" v={row.pxReg ? <span className="mono">{row.pxReg}</span> : '—'} />
              <Row k="Mileage" v={row.pxMileage ? `${Number(row.pxMileage).toLocaleString()} mi` : '—'} />
              <Row k="Notes" v={row.pxNotes} wide />
            </div>
          )}

          {/* ── Money ───────────────────────────────── */}
          <div className="od-block">
            <div className="od-h">Payment</div>
            <Row k="Status" v={
              row.paymentStatus === 'paid' ? <span className="pill pill-green"><span className="pill-dot" />paid</span>
                : row.paymentStatus === 'deposit_paid' ? <span className="pill pill-accent"><span className="pill-dot" />deposit paid</span>
                : row.paymentStatus === 'refunded' ? <span className="pill pill-grey">refunded</span>
                : <span className="pill pill-grey">nothing taken</span>
            } />
            <Row k="Taken so far" v={<strong className="mono">{money(paidSoFar)}</strong>} />
            <Row k="Still to settle" v={<span className="mono">{money(Math.max(0, (fin ? fin.deposit : total) - paidSoFar))}</span>} />
            <Row k="Reference" v={row.paymentRef ? <span className="mono">{row.paymentRef}</span> : null} />
            <Row k="Through" v={row.paymentProvider === 'transfer' ? 'bank transfer, recorded by you' : row.paymentProvider || null} />
            {row.transferSentAt && row.paymentStatus !== 'paid' && (
              <p className="od-note od-warn">
                <strong>{row.customerName} says they sent a bank transfer on {dateTime(row.transferSentAt)}.</strong>{' '}
                Look for it in your bank account, with <span className="mono">{row.id.toUpperCase().slice(-8)}</span> in
                the narration. When it is there, choose Record a bank transfer below.
              </p>
            )}
          </div>
        </div>

        {/* ── Their words ───────────────────────────── */}
        {row.note && (
          <div className="od-block full" style={{ marginTop: 14 }}>
            <div className="od-h">What they wrote</div>
            <p className="od-quote">{row.note}</p>
          </div>
        )}

        {/* ── Yours ─────────────────────────────────── */}
        <div className="od-block full" style={{ marginTop: 14 }}>
          <div className="od-h"><ICheck />Your note to them</div>
          {row.dealerNote
            ? <p className="od-quote">{row.dealerNote}</p>
            : <p className="od-note">Nothing yet. This shows on their account page, not as an email.</p>}
          <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={onNote}>
            {row.dealerNote ? 'Edit your note' : 'Write them a note'}
          </button>
        </div>

        {/* Status controls and refund, handed down from Orders. */}
        {children && <div className="od-acts">{children}</div>}
      </div>
    </div>
  );
}
