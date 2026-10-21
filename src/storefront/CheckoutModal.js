import { useState, useEffect } from 'react';
import { Modal, Field, Spinner, toast } from '../components/Ui';
import PaymentSheet from '../components/PaymentSheet';
import DateRangePicker from '../components/DateRangePicker';
import { stockFor } from '../lib/offer';
import { ICheck, ITag, IKey, ICard } from '../components/Icons';
import SuccessPanel from '../components/SuccessPanel';
import { daysBetween, today, addDays, shortDate, distanceUnit } from '../lib/format';
import { moneyIn } from '../lib/money';
import { rentalQuote, financeQuote, depositDue, payOptions, saleActions } from '../lib/pricing';
import {
  createOrder, createBooking, startPayment, paymentsMode, getCustomerProfile, rentalConflicts,
  rentalBlockedDays, notify,
} from '../backend';
import CustomerAuth from '../customer/CustomerAuth';

/**
 * One modal for both flows. A sale takes a price and, if the dealership offers
 * it, the shape of a finance deal; a hire takes dates and prices them off the
 * rate card. Either way the customer chooses how far they want to go now —
 * send an enquiry, put a deposit down, or pay the lot — from whichever of those
 * the dealership has switched on.
 */
export default function CheckoutModal({
  vehicle, dealership, mode, session, action = 'enquiry', initialFrom = '', initialTo = '',
  initialDriveAt = '', initialNote = '', onClose, onDone,
}) {
  const rent = mode === 'rent';
  const can = saleActions(dealership, vehicle);
  // Anyone with an account can place an order against themselves — a dealer
  // buying from another dealership is a customer like any other.
  const signedIn = Boolean(session?.userId);
  const money = moneyIn(dealership.currency);
  const options = payOptions(dealership);

  const [step, setStep] = useState('form');          // form → identify → paying → done
  const [saving, setSaving] = useState(false);
  const [provider, setProvider] = useState('simulated');
  const [payment, setPayment] = useState(null);
  const [settled, setSettled] = useState(null);
  const [sentTransfer, setSentTransfer] = useState(null); // sent straight to the dealer, not seen arriving yet
  const [placed, setPlaced] = useState(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState(session?.email || '');
  const [phone, setPhone] = useState('');
  // Starts with what the visitor already told the assistant, if they came
  // from the chat — still theirs to edit or clear before it's sent.
  const [note, setNote] = useState(initialNote);
  const [agreed, setAgreed] = useState(false);
  // Empty by default — the calendar shows what is free before anything is
  // chosen, rather than pre-filling dates that might already be taken. The
  // one exception is the assistant handing over dates a customer already
  // gave it; either way this is just a starting value the customer still
  // sees, can change, and gets checked live for real before they can submit.
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [errors, setErrors] = useState({});

  const [wantsFinance, setWantsFinance] = useState(action === 'finance');
  const [finDeposit, setFinDeposit] = useState(Math.round((vehicle.price || 0) * ((dealership.financeDepositPct || 10) / 100)));
  const [finMonths, setFinMonths] = useState(dealership.financeTerms?.[2] || 48);

  // Which button they pressed decides what this form opens as.
  const [intent, setIntent] = useState(
    action === 'reserve' ? 'deposit' : action === 'full' ? 'full' : 'enquiry'
  );
  const testDrive = action === 'test_drive';
  // Tomorrow at ten, unless the chat already agreed a day and time.
  const [driveAt, setDriveAt] = useState(initialDriveAt || `${addDays(today(), 1)}T10:00`);

  const [px, setPx] = useState(false);
  const [pxReg, setPxReg] = useState('');
  const [pxMileage, setPxMileage] = useState('');

  const [taken, setTaken] = useState(0);
  const [blocked, setBlocked] = useState([]);

  useEffect(() => { paymentsMode().then((m) => setProvider(m.provider)).catch(() => {}); }, []);

  // So a customer can see what's already taken before they pick a date, not
  // just get refused after. Same source the date picker's own check uses.
  useEffect(() => {
    if (!rent) return undefined;
    let cancelled = false;
    rentalBlockedDays(vehicle.id)
      .then((days) => { if (!cancelled) setBlocked(days || []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [rent, vehicle.id]);

  // A returning customer should not retype what they told us last time.
  useEffect(() => {
    if (!signedIn) return;
    getCustomerProfile().then((p) => {
      if (!p) return;
      setName((n) => n || p.fullName || '');
      setPhone((t) => t || p.phone || '');
    }).catch(() => {});
  }, [signedIn]);

  // Someone else's booking may cover these dates. Ask the server, because a
  // shopper cannot read other people's bookings and should not be able to.
  useEffect(() => {
    if (!rent || !from || !to) return undefined;
    let cancelled = false;
    rentalConflicts(vehicle.id, from, to)
      .then((n) => { if (!cancelled) setTaken(Number(n) || 0); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [rent, vehicle.id, from, to]);

  const fleet = stockFor(vehicle, mode);
  const datesFree = !rent || taken < fleet;

  const datesPicked = Boolean(from && to);
  const days = datesPicked ? daysBetween(from, to) : 0;
  const quote = rent ? rentalQuote(vehicle, days, dealership) : null;
  const total = rent ? quote.subtotal : Number(vehicle.price || 0);
  const deposit = depositDue(dealership, total);

  // A dealer's own free-text terms, plus a plain-numbers consequence for a
  // late return whenever they've actually set a fee for it — so "what happens
  // if I'm late" is never left to whatever the dealer remembered to type.
  const lateFeeLine = dealership.rentalLateFee > 0
    ? `Returned late, this costs ${money(dealership.rentalLateFee)} a day. If it isn't back by the return date and we haven't heard from you, ${dealership.name} may treat it as unreturned and take further action.`
    : '';
  const agreementText = rent ? [dealership.rentalTerms, lateFeeLine].filter(Boolean).join(' ') : '';

  const financeOffered = !rent && dealership.financeEnabled && vehicle.financeAvailable && vehicle.price > 0;
  const finance = financeOffered && wantsFinance
    ? financeQuote({ price: vehicle.price, deposit: finDeposit, apr: dealership.financeApr, months: finMonths })
    : null;

  const takesPayment = intent === 'deposit' || intent === 'full';

  // `intent` also reads 'enquiry' for test drives, finance applications and
  // hire-date requests — each of which already says what the customer wants.
  // Only a bare enquiry is just a question, and a blank one tells a dealer nothing.
  const plainEnquiry = !rent && !testDrive && !finance && intent === 'enquiry';
  const dueNow = intent === 'full' ? (rent ? quote.dueNow : total) : intent === 'deposit' ? deposit : 0;

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = 'Tell us who to contact';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.email = 'A valid email, please';
    if (plainEnquiry && note.trim().length < 10) e.note = 'Tell them what you’d like to know';
    if (rent) {
      if (!from) e.dates = 'Pick a pick-up day on the calendar';
      else if (!to) e.dates = 'Pick the day you bring it back';
      else if (new Date(to) <= new Date(from)) e.dates = 'Return date must be after pick-up';
      else if (days < quote.terms.minDays) e.dates = `${dealership.name} hires this one for ${quote.terms.minDays} days or more`;
      else if (quote.terms.maxDays && days > quote.terms.maxDays) e.dates = `${dealership.name} hires this one for up to ${quote.terms.maxDays} days at a time. For longer, ask them directly`;
      else if (!datesFree) e.dates = 'Those dates are taken. Try another pick-up or return day';
      if (agreementText && !agreed) e.agree = 'You need to agree to the hire terms to continue';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  /**
   * The storefront asks a shopper to sign in before this form ever opens, so
   * the identify step below is a safety net now — for a session that expired
   * while they were filling it in — rather than the normal way through.
   */
  const submit = () => {
    if (!validate()) return;
    if (!signedIn) { setStep('identify'); return; }
    placeOrder();
  };

  const placeOrder = async () => {
    setSaving(true);
    try {
      const shared = {
        dealershipId: dealership.id,
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        customerName: name.trim(),
        customerEmail: email.trim(),
        customerPhone: phone.trim(),
        currency: dealership.currency || 'USD',
        intent: testDrive ? 'test_drive' : intent,
        note: note.trim(),
      };

      const row = rent
        ? await createBooking({
          ...shared, from, to, days, total: quote.subtotal,
          depositDue: quote.deposit || null,
          breakdown: { lines: quote.lines, subtotal: quote.subtotal, deposit: quote.deposit, saved: quote.saved },
        })
        : await createOrder({
          ...shared, amount: total,
          testDriveAt: testDrive ? new Date(driveAt).toISOString() : null,
          pxWanted: px, pxReg: pxReg.trim(), pxMileage: pxMileage === '' ? null : Number(pxMileage),
          financeWanted: Boolean(finance),
          financeDeposit: finance?.deposit ?? null,
          financeTerm: finance?.months ?? null,
          financeMonthly: finance?.monthly ?? null,
        });

      setPlaced(row);
      onDone?.();
      notify({ type: 'placed', kind: rent ? 'booking' : 'order', subjectId: row.id });

      if (!takesPayment) { setStep('done'); return; }

      const opened = await startPayment({
        kind: rent ? 'booking' : 'order',
        dealershipId: dealership.id,
        subjectId: row.id,
        amount: dueNow,
        currency: dealership.currency || 'USD',
        email: email.trim(),
        detail: { intent, vehicle: vehicle.name, dealership: dealership.name },
      });
      setPayment(opened);
      setStep('paying');
    } catch (err) {
      const msg = err.message === 'SOLD_OUT' ? 'Someone just bought the last one.'
        : err.message === 'UNAVAILABLE' ? 'That vehicle is no longer available.'
        : err.message;
      toast(msg, 'error');
      setSaving(false);
      setStep('form');
    }
  };

  // ── Identify ────────────────────────────────────────────
  if (step === 'identify') {
    return (
      <Modal
        title="Confirm it is you"
        subtitle={`So ${dealership.name} can reach you, and you can check on this later.`}
        onClose={onClose}
      >
        <CustomerAuth
          dealership={dealership}
          defaultEmail={email}
          onCancel={() => setStep('form')}
          onDone={(s) => {
            if (s?.email) setEmail(s.email);
            setStep('placing');
            placeOrder();
          }}
        />
      </Modal>
    );
  }

  if (step === 'placing') {
    return (
      <Modal title="One moment" onClose={onClose}>
        <div style={{ display: 'grid', placeItems: 'center', padding: '26px 0' }}>
          <Spinner size={24} />
          <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 12 }}>
            {rent ? 'Reserving your dates…' : 'Placing your order…'}
          </p>
        </div>
      </Modal>
    );
  }

  // ── Paying ──────────────────────────────────────────────
  if (step === 'paying' && payment) {
    return (
      <PaymentSheet
        payment={payment}
        provider={provider}
        title={intent === 'deposit' ? `Reserve the ${vehicle.name}` : `Pay for the ${vehicle.name}`}
        summary={intent === 'deposit'
          ? `A ${money(deposit)} deposit holds it. The balance is settled with ${dealership.name}.`
          : `Paying ${dealership.name} in full.`}
        direct={{ kind: rent ? 'booking' : 'order', subjectId: placed.id, dealerName: dealership.name }}
        onPaid={(paidRow) => {
          // The receipt is the payment screen's to ask for, once per payment.
          setSettled(paidRow);
          setStep('done');
          onDone?.();
        }}
        onTransferSent={(info) => {
          setSentTransfer(info);
          setStep('done');
          onDone?.();
        }}
        onCancel={() => setStep('done')}
      />
    );
  }

  // ── Done ────────────────────────────────────────────────
  if (step === 'done') {
    // Cancelled at the card step? The order still stands, it just is not paid.
    const paid = Boolean(settled);
    // Sent by transfer is not paid until the dealer sees it arrive, and the
    // screen says so, in a different colour, rather than "reserved".
    const sent = !paid && Boolean(sentTransfer);

    // The headline says what actually happened — bought, reserved, hired or
    // asked — so the dealer's own message underneath can be about them.
    const headline = sent ? 'Your transfer is on its way'
      : testDrive ? 'Test drive booked in'
      : paid && rent && intent === 'full' ? 'Your hire is confirmed'
      : paid && rent ? 'Your dates are held'
      : paid && intent === 'full' ? `Congratulations, the ${vehicle.name} is yours`
      : paid ? `${vehicle.name} is reserved for you`
      : rent ? 'Your dates are requested'
      : finance ? 'Finance application sent'
      : 'Your enquiry is in';

    const sub = sent
      ? `${dealership.name} confirms it the moment it reaches their account, and you get an email. Until then your account shows it as waiting.`
      : testDrive
      ? `${dealership.name} will confirm the time, or offer you the nearest slot.`
      : paid ? `A receipt is on its way to ${email}.`
      : rent ? `${dealership.name} confirms your dates before anything is charged.`
      : `${dealership.name} will come back to you at ${email}.`;

    return (
      <SuccessPanel
        title={paid ? 'Payment received' : sent ? 'Transfer sent' : 'All done'}
        tone={sent ? 'waiting' : 'paid'}
        headline={headline}
        amount={paid ? money(settled.amount) : sent ? money(sentTransfer.amount) : undefined}
        amountNote={paid && intent === 'deposit' ? 'deposit paid' : sent ? 'sent by bank transfer' : undefined}
        message={sub}
        note={dealership.successMessage ? { from: `From ${dealership.name}`, text: dealership.successMessage } : null}
        facts={[
          rent && `Pick-up ${shortDate(from)}, back ${shortDate(to)}, ${days} day${days !== 1 ? 's' : ''}.`,
          testDrive && `You asked for ${new Date(driveAt).toLocaleString()}.`,
          finance && `Finance request: ${money(finance.monthly, { cents: true })} a month over ${finance.months} months, after a ${money(finance.deposit)} deposit. Subject to status.`,
          px && 'They will check the car you want to swap and tell you how much it takes off the price.',
          !paid && !sent && intent !== 'enquiry' && 'Nothing charged yet. You can pay from your account once they confirm.',
        ]}
        reference={(placed?.id || '').toUpperCase().slice(-8)}
        onClose={onClose}
      />
    );
  }

  // ── Form ────────────────────────────────────────────────
  const noteField = (
    <Field
      label={plainEnquiry ? 'Your question' : 'Anything we should know?'}
      error={errors.note}
      hint={plainEnquiry
        ? `What would you like ${dealership.name} to tell you about this one?`
        : rent
          ? 'Optional: a child seat, an early pick-up, anything else.'
          : testDrive
            ? 'Optional: which model or trim you want to try, or a better time to reach you.'
            : 'Optional: a preferred collection date, or a question before you commit.'}
    >
      <textarea className={`input${errors.note ? ' bad' : ''}`} value={note}
        onChange={(e) => setNote(e.target.value)} disabled={saving}
        style={{ minHeight: plainEnquiry ? 96 : 60 }}
        placeholder={plainEnquiry
          ? 'Is the duty fully paid? Do you accept swaps?…'
          : rent
            ? "I'll need a child seat for a 4-year-old…"
            : testDrive
              ? "Would the automatic be available to try as well…"
              : 'Is the service history complete…'}
      />
    </Field>
  );

  const payLabel = !signedIn
    ? 'Continue'
    : testDrive
      ? 'Book the test drive'
      : rent && !datesPicked
        ? 'Pick your dates'
        : intent === 'enquiry'
          ? (rent ? `Request ${days} day${days !== 1 ? 's' : ''}` : 'Send enquiry')
          : `Continue · ${money(dueNow)}`;

  const hold = `${money(deposit)}${dealership.reserveRefundable === false ? '' : ' refundable'} `
    + `holds it for ${dealership.reserveHoldHours || 48} hours`;

  const title = rent ? `Hire the ${vehicle.name}`
    : testDrive ? 'Book a test drive'
    : action === 'finance' ? 'Apply for finance'
    : intent === 'deposit' ? `Reserve the ${vehicle.name}`
    : intent === 'full' ? `Buy the ${vehicle.name}`
    : `Ask about the ${vehicle.name}`;

  const subtitle = rent
    ? `${dealership.name} confirms your dates before anything is charged.`
    : testDrive ? `${dealership.name} will confirm the time by email.`
    : action === 'finance' ? 'No credit check yet. This is a decision in principle.'
    : intent === 'deposit' ? hold.charAt(0).toUpperCase() + hold.slice(1) + '. The balance is arranged with the dealership.'
    : intent === 'full' ? `Paying ${dealership.name} in full.`
    : `${dealership.name} will get back to you about this one.`;

  return (
    <Modal
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary grow" onClick={submit} disabled={saving}>
            {saving ? <><Spinner size={14} />Sending…</> : payLabel}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Your name" error={errors.name}>
          <input className={`input${errors.name ? ' bad' : ''}`} value={name}
            onChange={(e) => setName(e.target.value)} placeholder="Alex Moreau" disabled={saving} autoFocus />
        </Field>

        <Field
          label="Email"
          error={errors.email}
          hint={signedIn ? 'Signed in, so this order will be saved to your account.' : undefined}
        >
          <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
            disabled={saving || signedIn} />
        </Field>

        <Field label="Phone" hint="How the dealership reaches you about this one.">
          <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="+234 801 234 5678" disabled={saving} />
        </Field>

        {/* On a plain enquiry the question *is* the form, so it comes first. */}
        {plainEnquiry && noteField}

        {testDrive && (
          <Field
            label="When would suit you?"
            hint="Pick a time and the dealership will confirm it, or offer the nearest slot."
          >
            <input className="input" type="datetime-local" value={driveAt} min={`${today()}T07:00`}
              onChange={(e) => setDriveAt(e.target.value)} disabled={saving} />
          </Field>
        )}

        {rent && (
          <Field label="Pick-up and drop-off" error={errors.dates}
            hint={quote.terms.maxDays
              ? `${quote.terms.minDays}–${quote.terms.maxDays} days · drivers ${quote.terms.minAge} and over`
              : `${quote.terms.minDays} day minimum · drivers ${quote.terms.minAge} and over`}>
            <DateRangePicker
              from={from}
              to={to}
              blocked={blocked}
              minDays={quote.terms.minDays}
              maxDays={quote.terms.maxDays}
              disabled={saving}
              onPick={(f, t) => { setFrom(f); setTo(t); }}
            />
            {from && to && (
              <div className="blocked-hint">
                {shortDate(from)} → {shortDate(to)} · {days} day{days !== 1 ? 's' : ''}
              </div>
            )}
            {!datesFree && from && to && (
              <span className="err">Taken for those dates. Try a different pick-up or return day.</span>
            )}
          </Field>
        )}

        {/* ── What it comes to ─────────────────────────── */}
        {/* Nothing to total up until there are dates to total. */}
        {(!rent || datesPicked) && (
        <div className="rent-calc">
          {rent ? (
            <>
              {quote.lines.map((l) => (
                <div className="calc-row" key={l.key}>
                  <span>{l.label} × {l.qty}</span>
                  <span className="mono">{money(l.total)}</span>
                </div>
              ))}
              {quote.saved > 0 && (
                <div className="calc-row saved">
                  <span><ICheck />Rate card saving</span>
                  <span className="mono">−{money(quote.saved)}</span>
                </div>
              )}
              <div className="calc-row total">
                <span>Hire total · {days} day{days !== 1 ? 's' : ''}</span>
                <span className="mono">{money(quote.subtotal)}</span>
              </div>
              {quote.deposit > 0 && (
                <div className="calc-row">
                  <span>Refundable deposit</span>
                  <span className="mono">{money(quote.deposit)}</span>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="calc-row total">
                <span>Price</span>
                <span className="mono">{money(total)}</span>
              </div>
              {vehicle.warrantyMonths > 0 && (
                <div className="calc-row"><span>Warranty</span><span>{vehicle.warrantyMonths} months</span></div>
              )}
            </>
          )}
        </div>
        )}

        {/* ── Finance ──────────────────────────────────── */}
        {financeOffered && (
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={wantsFinance} onChange={(e) => setWantsFinance(e.target.checked)} disabled={saving} />
              <span>
                <strong>I would like finance</strong><br />
                <span className="hint">{dealership.name} will send a decision in principle, with no credit check yet.</span>
              </span>
            </label>

            {wantsFinance && (
              <div className="finance compact" style={{ marginTop: 10 }}>
                <div className="finance-figure">
                  <span className="finance-monthly mono">{money(finance.monthly, { cents: true })}</span>
                  <span className="finance-per">per month</span>
                </div>
                <label className="finance-ctl">
                  <span>Deposit <strong className="mono">{money(finDeposit)}</strong></span>
                  <input type="range" min={Math.round(vehicle.price * 0.05)} max={Math.round(vehicle.price * 0.6)}
                    step={Math.max(50, Math.round(vehicle.price / 200))} value={finDeposit}
                    onChange={(e) => setFinDeposit(Number(e.target.value))} disabled={saving} aria-label="Finance deposit" />
                </label>
                <div className="finance-terms">
                  {(dealership.financeTerms || [24, 36, 48, 60]).map((t) => (
                    <button key={t} type="button" className={`term-btn${t === finMonths ? ' on' : ''}`}
                      onClick={() => setFinMonths(t)} disabled={saving}>{t} mo</button>
                  ))}
                </div>
                <p className="finance-rep">
                  {money(finance.financed)} over {finance.months} months at {finance.apr}% APR ·
                  total payable {money(finance.totalPayable)}. Subject to status.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ── How far to go now ────────────────────────── */}
        {!testDrive && (options.deposit || options.full) && (
          <div className="field">
            <label className="label">How would you like to do this?</label>
            <div className="intent-picks">
              <IntentPick
                on={intent === 'enquiry'} onPick={() => setIntent('enquiry')} icon={rent ? <IKey /> : <ITag />}
                title={rent ? 'Request these dates' : 'Enquire first'}
                note="No payment. The dealership gets in touch."
              />
              {options.deposit && deposit > 0 && (
                <IntentPick
                  on={intent === 'deposit'} onPick={() => setIntent('deposit')} icon={<ICard />}
                  title={rent ? `Pay a ${money(deposit)} deposit` : `Reserve · ${money(deposit)}`}
                  note={rent ? 'Holds the car for your dates.' : hold.charAt(0).toUpperCase() + hold.slice(1) + '.'}
                />
              )}
              {options.full && (
                <IntentPick
                  on={intent === 'full'} onPick={() => setIntent('full')} icon={<ICard />}
                  title={`Pay ${money(rent ? quote.dueNow : total)} now`}
                  note={rent && quote.deposit > 0 ? 'Hire plus the refundable deposit.' : 'Settled in full.'}
                />
              )}
            </div>
          </div>
        )}

        {rent && agreementText && (
          <div className="field">
            <label className="label">Hire agreement</label>
            <p className="hint" style={{ lineHeight: 1.6 }}>{agreementText}</p>
            <label className="check" style={{ marginTop: 8 }}>
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={saving} />
              <span>I agree to {dealership.name}'s hire terms above.</span>
            </label>
            {errors.agree && <span className="err">{errors.agree}</span>}
          </div>
        )}

        {!rent && can.partExchange && (
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={px} onChange={(e) => setPx(e.target.checked)} disabled={saving} />
              <span>
                <strong>I have a car to swap</strong><br />
                <span className="hint">{dealership.name} will check it and tell you how much it takes off the price.</span>
              </span>
            </label>

            {px && (
              <div className="rent-dates" style={{ marginTop: 10 }}>
                <input className="input mono" value={pxReg} placeholder="Plate number"
                  onChange={(e) => setPxReg(e.target.value.toUpperCase())} disabled={saving}
                  aria-label="Plate number of the car you want to swap" />
                <input className="input" type="number" value={pxMileage} placeholder={`Mileage (${distanceUnit(dealership)})`}
                  onChange={(e) => setPxMileage(e.target.value)} disabled={saving}
                  aria-label="Mileage of the car you want to swap" />
              </div>
            )}
          </div>
        )}

        {!plainEnquiry && noteField}
      </div>
    </Modal>
  );
}

const IntentPick = ({ on, onPick, icon, title, note }) => (
  <button type="button" className={`intent-pick${on ? ' on' : ''}`} onClick={onPick} aria-pressed={on}>
    <span className="intent-ic">{icon}</span>
    <span>
      <strong>{title}</strong>
      <span className="hint">{note}</span>
    </span>
    {on && <ICheck />}
  </button>
);
