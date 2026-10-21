import { useState, useEffect } from 'react';
import { brand } from '../lib/brand';
import {
  updateOrderStatus, updateBookingStatus, refundPayment, setDealerNote,
  markRefundedOffline, paymentsMode, notify, recordTransfer,
} from '../backend';
import { Empty, Confirm, Modal, Spinner, toast } from '../components/Ui';
import { date, shortDate, dateTime, distance } from '../lib/format';
import { moneyIn } from '../lib/money';
import { navigate } from '../lib/router';
import OrderDetail from './OrderDetail';

const ORDER_FLOW = ['pending', 'confirmed', 'completed', 'cancelled', 'refunded'];
const RENT_FLOW = ['pending', 'confirmed', 'active', 'returned', 'cancelled', 'refunded'];
const PAID_STATES = ['paid', 'deposit_paid'];
// Once the car has changed hands, the money is not ours to give back from a
// dashboard button — a completed sale or a returned hire settles outside this.
const CLOSED = ['completed', 'returned'];

const TONE = {
  pending: 'amber', confirmed: 'accent', completed: 'green',
  active: 'violet', returned: 'green', cancelled: 'grey', refunded: 'grey',
};

// "Active" means picked up and not yet back — this is the one case worth its
// own word: active, past its own return date, with nobody having moved it on.
const overdue = (r) => r.status === 'active' && new Date(`${r.to}T00:00:00`) < new Date();
const daysLate = (r) => Math.max(1, Math.round((Date.now() - new Date(`${r.to}T00:00:00`)) / 86_400_000));

/**
 * Sales orders and rental bookings are the same table with different columns,
 * so one component renders both — `kind` picks the shape.
 */
// canMoney is false for an account manager: the database refuses them a
// refund or a recorded transfer anyway, so the buttons aren't offered.
export default function Orders({ kind, rows, dealership, reload, openId, canMoney = true }) {
  const [busy, setBusy] = useState(null);
  const [open, setOpen] = useState(null);
  const [refundTarget, setRefundTarget] = useState(null);
  const [pendingCancel, setPendingCancel] = useState(null);
  const [offline, setOffline] = useState(null);   // refunded outside Forecourt
  const [receiving, setReceiving] = useState(null); // a bank transfer being recorded
  const [receivedAmount, setReceivedAmount] = useState('');
  const [recording, setRecording] = useState(false);
  const [noteTarget, setNoteTarget] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [provider, setProvider] = useState('simulated');
  const rent = kind === 'rent';
  const flow = rent ? RENT_FLOW : ORDER_FLOW;
  const money = moneyIn(dealership?.currency);

  useEffect(() => { paymentsMode().then((m) => setProvider(m.provider)).catch(() => {}); }, []);

  const setStatus = async (id, status) => {
    setBusy(id);
    try {
      if (rent) await updateBookingStatus(id, status);
      else await updateOrderStatus(id, status);
      await reload();
      toast(`Marked ${status}`, 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
  };

  /**
   * Cancelling never touched the money — a dealer could cancel a paid order
   * and nothing anywhere said it still owed a refund. This catches exactly
   * that transition and asks, rather than letting it happen silently.
   *
   * "Refunded" is the other direction: money given back outside Forecourt,
   * which we can only record, never perform.
   */
  const chooseStatus = (r, status) => {
    if (status === 'cancelled' && PAID_STATES.includes(r.paymentStatus)) {
      setPendingCancel({ row: r, status });
      return;
    }
    if (status === 'refunded') { setOffline(r); return; }
    setStatus(r.id, status);
  };

  const doOfflineRefund = async () => {
    const r = offline;
    setBusy(r.id);
    try {
      const k = rent ? 'booking' : 'order';
      if (PAID_STATES.includes(r.paymentStatus)) await markRefundedOffline({ kind: k, subjectId: r.id });
      if (rent) await updateBookingStatus(r.id, 'refunded');
      else await updateOrderStatus(r.id, 'refunded');
      await reload();
      toast('Marked refunded', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
    setOffline(null);
  };

  /** What is still owed, the way the order's own page works it out. */
  const stillOwed = (r) => {
    const financed = !rent && r.financeWanted && Number(r.financeDeposit) > 0;
    const total = financed ? Number(r.financeDeposit) : Number(rent ? r.total : r.amount) || 0;
    return Math.max(0, total - Number(r.amountPaid || 0));
  };

  const openReceive = (r) => { setReceivedAmount(String(Math.round(stillOwed(r)) || '')); setReceiving(r); };

  /**
   * Money that reached the dealer's own account by transfer. Recorded by the
   * dealer, because only the dealer can see their bank; it then counts like
   * any other payment, confirms the order, and emails the buyer a receipt.
   */
  const doReceive = async () => {
    const r = receiving;
    const amount = Number(String(receivedAmount).replace(/[^\d.]/g, ''));
    if (!(amount > 0)) { toast('How much arrived?', 'error'); return; }
    setRecording(true);
    try {
      const paid = await recordTransfer(rent ? 'booking' : 'order', r.id, amount);
      notify({ type: 'receipt', reference: paid.reference });
      await reload();
      toast(`${money(amount, { currency: r.currency })} recorded. ${r.customerName} has been emailed a receipt`, 'success');
      setReceiving(null);
    } catch (err) {
      toast(err.message, 'error');
    }
    setRecording(false);
  };

  /** A transfer the dealer received is given back by the dealer, from their bank. */
  const askRefund = (r) => (r.paymentProvider === 'transfer' ? setOffline(r) : setRefundTarget(r));

  const doRefund = async () => {
    const r = refundTarget;
    setBusy(r.id);
    try {
      const kind = rent ? 'booking' : 'order';
      await refundPayment({ kind, subjectId: r.id, reference: r.paymentRef, provider });
      notify({ type: 'refunded', kind, subjectId: r.id });
      await reload();
      toast('Refunded', 'success');
    } catch (err) {
      toast(err.message, 'error');
    }
    setBusy(null);
    setRefundTarget(null);
  };

  const openNote = (r) => { setNoteDraft(r.dealerNote || ''); setNoteTarget(r); };

  const saveNote = async () => {
    setNoteSaving(true);
    try {
      const kind = rent ? 'booking' : 'order';
      await setDealerNote({ kind, subjectId: noteTarget.id, note: noteDraft.trim() });
      await reload();
      toast('Note saved', 'success');
      setNoteTarget(null);
    } catch (err) {
      toast(err.message, 'error');
    }
    setNoteSaving(false);
  };

  const revenue = rows
    .filter((r) => ['completed', 'returned', 'active', 'confirmed'].includes(r.status))
    .reduce((sum, r) => sum + Number(rent ? r.total : r.amount), 0);
  const overdueCount = rent ? rows.filter(overdue).length : 0;

  // Shared by the table and the single-order page, so a refund started from
  // either one gets the same confirmation.
  const dialogs = (
    <>
      {refundTarget && (
        <Confirm
          title={`Refund ${money(refundTarget.amountPaid, { currency: refundTarget.currency })}?`}
          message={`This gives the money back to ${refundTarget.customerName}, through ${provider === 'simulated' ? 'test mode' : provider}. It cannot be undone from here.`}
          confirmLabel="Refund"
          onConfirm={doRefund}
          onCancel={() => setRefundTarget(null)}
        />
      )}

      {pendingCancel && (
        <Confirm
          title="This one was already paid"
          message={`${money(pendingCancel.row.amountPaid, { currency: pendingCancel.row.currency })} has been taken from ${pendingCancel.row.customerName}. Cancelling does not refund it automatically. Refund it first, or cancel now and refund separately.`}
          confirmLabel="Cancel anyway"
          onConfirm={async () => { await setStatus(pendingCancel.row.id, pendingCancel.status); setPendingCancel(null); }}
          onCancel={() => setPendingCancel(null)}
        />
      )}

      {receiving && (
        <Confirm
          title="Record a bank transfer"
          message={
            <>
              <strong>Only do this once the money is in your bank account.</strong> Open your banking app and find it
              there. A screenshot, a forwarded SMS alert or a &ldquo;transfer successful&rdquo; page is not proof: all three
              are easy to fake.
              {receiving.transferSentAt && <> {receiving.customerName} said they sent it on {dateTime(receiving.transferSentAt)}.</>}
              <label className="label" style={{ display: 'block', marginTop: 14 }}>How much arrived</label>
              <input
                className="input mono" inputMode="decimal" value={receivedAmount} autoFocus disabled={recording}
                onChange={(e) => setReceivedAmount(e.target.value.replace(/[^\d.,]/g, ''))}
              />
              <span className="hint" style={{ display: 'block', marginTop: 6 }}>
                {money(stillOwed(receiving), { currency: receiving.currency })} is still owed. Recording it
                {receiving.status === 'pending' ? ` confirms this ${rent ? 'booking' : 'order'},` : ''} brings
                the balance down, and emails {receiving.customerName} a receipt. It cannot be undone from here.
              </span>
            </>
          }
          confirmLabel="Yes, it is in my account"
          confirmDisabled={!(Number(String(receivedAmount).replace(/[^\d.]/g, '')) > 0)}
          onConfirm={doReceive}
          onCancel={() => { if (!recording) setReceiving(null); }}
        />
      )}

      {offline && (
        <Confirm
          title="Mark this as refunded?"
          message={PAID_STATES.includes(offline.paymentStatus)
            ? `This records that you have already given ${money(offline.amountPaid, { currency: offline.currency })} back to ${offline.customerName} some other way: a transfer, cash, or your own provider. ${brand()} does not move any money here, it only updates the record.${offline.paymentProvider === 'transfer' ? ' Their payment came by bank transfer, so send it back from your bank first.' : ''}`
            : `Nothing was taken through ${brand()} for this one, so this just marks it refunded on the record for ${offline.customerName}.`}
          confirmLabel="Yes, it is refunded"
          onConfirm={doOfflineRefund}
          onCancel={() => setOffline(null)}
        />
      )}

      {noteTarget && (
        <Modal
          title={`Note for ${noteTarget.customerName}`}
          subtitle="Shows on their account page, not sent as an email."
          onClose={() => setNoteTarget(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setNoteTarget(null)} disabled={noteSaving}>Cancel</button>
              <button className="btn btn-primary grow" onClick={saveNote} disabled={noteSaving}>
                {noteSaving ? <Spinner size={14} /> : 'Save note'}
              </button>
            </>
          }
        >
          <textarea
            className="input"
            style={{ minHeight: 90 }}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Waiting on the finance company, ready for collection Friday, anything else worth telling them…"
            disabled={noteSaving}
            autoFocus
          />
        </Modal>
      )}
    </>
  );

  // ── One order, on its own page ──────────────────────────
  const listPath = `/dashboard/${rent ? 'rentals' : 'orders'}`;
  if (openId) {
    const one = rows.find((r) => r.id === openId);
    if (!one) {
      return (
        <div className="sec">
          <div className="sec-bd">
            <Empty
              icon="🔎"
              title="Not in this list"
              message="It may have been removed, or belong to the other tab."
              action={<button className="btn btn-ghost" onClick={() => navigate(listPath)}>Back to the list</button>}
            />
          </div>
        </div>
      );
    }
    return (
      <>
        <OrderDetail
          row={one}
          kind={kind}
          dealership={dealership}
          onBack={() => navigate(listPath)}
          onNote={() => openNote(one)}
        >
          <span className="od-k">Move to</span>
          <select
            className="input"
            style={{ padding: '7px 28px 7px 10px', fontSize: 13, width: 'auto' }}
            value={one.status}
            disabled={busy === one.id}
            onChange={(e) => chooseStatus(one, e.target.value)}
            aria-label={`Status for ${one.customerName}`}
          >
            {flow.map((s) => <option key={s} value={s} style={{ textTransform: 'capitalize' }}>{s}</option>)}
          </select>

          {canMoney && stillOwed(one) > 0 && !['cancelled', 'refunded'].includes(one.status) && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy === one.id} onClick={() => openReceive(one)}>
              Record a bank transfer
            </button>
          )}

          {canMoney && PAID_STATES.includes(one.paymentStatus) && !CLOSED.includes(one.status) && (
            <button type="button" className="btn btn-danger btn-sm" style={{ marginLeft: 'auto' }}
              disabled={busy === one.id} onClick={() => askRefund(one)}>
              Refund {money(one.amountPaid, { currency: one.currency })}
            </button>
          )}
        </OrderDetail>
        {dialogs}
      </>
    );
  }

  return (
    <div className="sec">
      <div className="sec-hd">
        <div>
          <div className="sec-h">{rent ? 'Rental bookings' : 'Sales orders'}</div>
          <div className="sec-s">
            {rows.length} {rent ? 'booking' : 'order'}{rows.length !== 1 ? 's' : ''} · {money(revenue)} booked
          </div>
          <div className="sec-s" style={{ marginTop: 4 }}>
            {rent
              ? 'Confirming a booking holds those dates on the storefront. Move it to active when the customer picks the car up, and to returned when it comes back. Cancelling frees the dates.'
              : 'Confirming an order takes the vehicle off the storefront. Cancelling puts it back.'}
          </div>
        </div>
        {overdueCount > 0 && (
          <span className="pill pill-red"><span className="pill-dot" />
            {overdueCount} overdue
          </span>
        )}
      </div>

      {rows.length === 0 ? (
        <Empty
          icon={rent ? '🗓️' : '🧾'}
          title={rent ? 'No bookings yet' : 'No orders yet'}
          message={rent
            ? 'When someone reserves a vehicle on your storefront, it lands here.'
            : 'When someone buys from your storefront, the order lands here.'}
        />
      ) : (
        <div className="sec-bd flush">
          <div className="tbl-wrap" style={{ border: 'none', borderRadius: 0 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Vehicle</th>
                  {rent ? <th>Dates</th> : <th>Placed</th>}
                  <th>{rent ? 'Total' : 'Amount'}</th>
                  <th>Payment</th>
                  <th>Status</th>
                  <th style={{ width: 150 }}>Move to</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{r.customerName}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.customerEmail}</div>
                      {r.customerPhone && (
                        <a className="row-note link" href={`tel:${r.customerPhone.replace(/\s+/g, '')}`}>
                          {r.customerPhone}
                        </a>
                      )}
                      <button type="button" className="row-note link" onClick={() => openNote(r)}>
                        {r.dealerNote ? 'edit your note' : 'add a note for them'}
                      </button>
                    </td>
                    <td>
                      <button type="button" className="link-quiet" style={{ fontWeight: 600, textAlign: 'left' }}
                        onClick={() => navigate(`${listPath}/${r.id}`)}>
                        {r.vehicleName}
                      </button>
                      <div className="row-tags">
                        {r.intent === 'test_drive' && <span className="pill pill-violet">test drive</span>}
                        {r.intent === 'deposit' && <span className="pill pill-accent">reservation</span>}
                        {r.financeWanted && <span className="pill pill-grey">finance</span>}
                        {r.pxWanted && <span className="pill pill-grey">swap</span>}
                      </div>
                      <button type="button" className="row-note link" onClick={() => navigate(`${listPath}/${r.id}`)}>
                        open full details
                      </button>
                      {r.testDriveAt && (
                        <div className="row-note">wants {dateTime(r.testDriveAt)}</div>
                      )}
                      {r.pxWanted && (r.pxReg || r.pxMileage) && (
                        <div className="row-note">
                          swap: {[r.pxReg, r.pxMileage && distance(r.pxMileage, dealership)]
                            .filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {rent
                        ? <>
                            <div>{shortDate(r.from)} → {shortDate(r.to)}</div>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.days} day{r.days !== 1 ? 's' : ''}</div>
                          </>
                        : date(r.createdAt)}
                    </td>
                    <td className="mono" style={{ fontWeight: 650 }}>
                      {money(rent ? r.total : r.amount, { currency: r.currency || dealership?.currency })}
                      {r.financeWanted && <div className="row-note">finance asked</div>}
                      {r.note && (
                        <button type="button" className="row-note link" onClick={() => setOpen(open === r.id ? null : r.id)}>
                          {open === r.id ? 'hide note' : 'has a note'}
                        </button>
                      )}
                      {open === r.id && <div className="row-quote">{r.note}</div>}
                    </td>
                    <td>
                      {r.paymentStatus === 'paid' ? (
                        <span className="pill pill-green"><span className="pill-dot" />paid</span>
                      ) : r.paymentStatus === 'deposit_paid' ? (
                        <span className="pill pill-accent" title={`Deposit of ${money(r.amountPaid, { currency: r.currency })} received`}>
                          <span className="pill-dot" />deposit
                        </span>
                      ) : r.paymentStatus === 'refunded' ? (
                        <span className="pill pill-grey">refunded</span>
                      ) : (
                        <span className="pill pill-grey">enquiry</span>
                      )}
                      {r.transferSentAt && r.paymentStatus !== 'paid' && (
                        <button type="button" className="pill pill-amber" style={{ marginLeft: 4, cursor: 'pointer' }}
                          title={`Says they sent a transfer on ${dateTime(r.transferSentAt)}. Check your bank, then record it.`}
                          onClick={() => navigate(`${listPath}/${r.id}`)}>
                          <span className="pill-dot" />says they paid
                        </button>
                      )}
                      {PAID_STATES.includes(r.paymentStatus) && (
                        CLOSED.includes(r.status)
                          ? <span className="row-note">{rent ? 'hire closed' : 'sale closed'}</span>
                          : canMoney && (
                            <button type="button" className="row-note link" disabled={busy === r.id}
                              onClick={() => askRefund(r)}>
                              refund
                            </button>
                          )
                      )}
                    </td>
                    <td>
                      {rent && overdue(r) ? (
                        <span className="pill pill-red" title={`Due back ${shortDate(r.to)}`}>
                          <span className="pill-dot" />{daysLate(r)} day{daysLate(r) !== 1 ? 's' : ''} overdue
                        </span>
                      ) : (
                        <span className={`pill pill-${TONE[r.status] || 'grey'}`} style={{ textTransform: 'capitalize' }}>
                          {r.status}
                        </span>
                      )}
                    </td>
                    <td>
                      <select
                        className="input"
                        style={{ padding: '6px 26px 6px 9px', fontSize: 12.5 }}
                        value={r.status}
                        disabled={busy === r.id}
                        onChange={(e) => chooseStatus(r, e.target.value)}
                        aria-label={`Status for ${r.customerName}`}
                      >
                        {flow.map((s) => (
                          <option key={s} value={s} style={{ textTransform: 'capitalize' }}>{s}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {dialogs}
    </div>
  );
}
