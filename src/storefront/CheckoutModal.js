import { useState, useEffect } from 'react';
import { Modal, Field, Spinner, toast } from '../components/Ui';
import PaymentSheet from '../components/PaymentSheet';
import { ICheck, ITag, IKey, ICard } from '../components/Icons';
import { daysBetween, today, addDays } from '../lib/format';
import { moneyIn } from '../lib/money';
import { rentalQuote, financeQuote, depositDue, payOptions } from '../lib/pricing';
import { createOrder, createBooking, startPayment, paymentsMode, getCustomerProfile } from '../backend';
import CustomerAuth from '../customer/CustomerAuth';

/**
 * One modal for both flows. A sale takes a price and, if the dealership offers
 * it, the shape of a finance deal; a hire takes dates and prices them off the
 * rate card. Either way the customer chooses how far they want to go now —
 * send an enquiry, put a deposit down, or pay the lot — from whichever of those
 * the dealership has switched on.
 */
export default function CheckoutModal({ vehicle, dealership, mode, session, onClose, onDone }) {
  const rent = mode === 'rent';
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
  const [placed, setPlaced] = useState(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState(session?.email || '');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(addDays(today(), 3));
  const [errors, setErrors] = useState({});

  const [wantsFinance, setWantsFinance] = useState(false);
  const [finDeposit, setFinDeposit] = useState(Math.round((vehicle.price || 0) * ((dealership.financeDepositPct || 10) / 100)));
  const [finMonths, setFinMonths] = useState(dealership.financeTerms?.[2] || 48);

  const [intent, setIntent] = useState('enquiry');

  useEffect(() => { paymentsMode().then((m) => setProvider(m.provider)).catch(() => {}); }, []);

  // A returning customer should not retype what they told us last time.
  useEffect(() => {
    if (!signedIn) return;
    getCustomerProfile().then((p) => {
      if (!p) return;
      setName((n) => n || p.fullName || '');
      setPhone((t) => t || p.phone || '');
    }).catch(() => {});
  }, [signedIn]);

  const days = daysBetween(from, to);
  const quote = rent ? rentalQuote(vehicle, days, dealership) : null;
  const total = rent ? quote.subtotal : Number(vehicle.price || 0);
  const deposit = depositDue(dealership, total);

  const financeOffered = !rent && dealership.financeEnabled && vehicle.financeAvailable && vehicle.price > 0;
  const finance = financeOffered && wantsFinance
    ? financeQuote({ price: vehicle.price, deposit: finDeposit, apr: dealership.financeApr, months: finMonths })
    : null;

  const dueNow = intent === 'full' ? (rent ? quote.dueNow : total) : intent === 'deposit' ? deposit : 0;

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = 'Tell us who to contact';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.email = 'A valid email, please';
    if (rent) {
      if (!from || !to) e.dates = 'Pick both dates';
      else if (new Date(to) <= new Date(from)) e.dates = 'Return date must be after pick-up';
      else if (days < quote.terms.minDays) e.dates = `${dealership.name} hires this one for ${quote.terms.minDays} days or more`;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  /**
   * Orders belong to an account, so an unrecognised shopper is identified
   * first — after the form, not before it, so nobody is asked to sign in
   * before they have seen what it costs.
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
        intent,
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
          financeWanted: Boolean(finance),
          financeDeposit: finance?.deposit ?? null,
          financeTerm: finance?.months ?? null,
          financeMonthly: finance?.monthly ?? null,
        });

      setPlaced(row);
      onDone?.();

      if (intent === 'enquiry') { setStep('done'); return; }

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
        onPaid={(paidRow) => { setSettled(paidRow); setStep('done'); onDone?.(); }}
        onCancel={() => setStep('done')}
      />
    );
  }

  // ── Done ────────────────────────────────────────────────
  if (step === 'done') {
    // Cancelled at the card step? The order still stands, it just is not paid.
    const paid = Boolean(settled);
    return (
      <Modal
        title={paid ? 'Payment received' : rent ? 'Booking requested' : 'Order placed'}
        onClose={onClose}
        footer={<button className="btn btn-primary btn-block" onClick={onClose}>Done</button>}
      >
        <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
          <div style={{
            width: 52, height: 52, borderRadius: '50%', background: 'var(--green-soft)',
            color: 'var(--green)', display: 'grid', placeItems: 'center', margin: '0 auto 16px',
          }}>
            <ICheck width={26} height={26} />
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {rent ? `${vehicle.name} is reserved` : `${vehicle.name} is yours`}
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 }}>
            {dealership.name} will confirm by email at <strong style={{ color: 'var(--ink-2)' }}>{email}</strong>.
            {rent && ` Pick-up ${from}, return ${to}.`}
            {paid
              ? ` We have taken ${money(settled.amount)}${intent === 'deposit' ? ' as a deposit' : ''}.`
              : intent !== 'enquiry' ? ' Nothing has been charged — they will send you a payment link.' : ''}
            {finance && ` Your finance request — ${money(finance.monthly, { cents: true })} a month over ${finance.months} months — is with them too.`}
          </p>
          <div className="pill pill-grey mono" style={{ marginTop: 14 }}>
            Reference {(placed?.id || '').toUpperCase().slice(-8)}
          </div>
        </div>
      </Modal>
    );
  }

  // ── Form ────────────────────────────────────────────────
  const payLabel = !signedIn
    ? 'Continue'
    : intent === 'enquiry'
      ? (rent ? `Request ${days} day${days !== 1 ? 's' : ''}` : 'Send enquiry')
      : `Continue · ${money(dueNow)}`;

  return (
    <Modal
      title={rent ? `Reserve the ${vehicle.name}` : `Buy the ${vehicle.name}`}
      subtitle={rent
        ? `${dealership.name} confirms availability before anything is charged.`
        : `Talk to ${dealership.name}, or secure it now.`}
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
          hint={signedIn ? 'Signed in — this order will be saved to your account.' : 'We send a six-digit code to confirm it is you.'}
        >
          <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
            disabled={saving || signedIn} />
        </Field>

        <Field label="Phone" hint="How the dealership reaches you about this one.">
          <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
            placeholder="+234 801 234 5678" disabled={saving} />
        </Field>

        {rent && (
          <Field label="Rental dates" error={errors.dates}
            hint={`${quote.terms.minDays} day minimum · drivers ${quote.terms.minAge} and over`}>
            <div className="rent-dates">
              <input className="input" type="date" value={from} min={today()}
                onChange={(e) => setFrom(e.target.value)} disabled={saving} aria-label="Pick-up date" />
              <input className="input" type="date" value={to} min={addDays(from, 1)}
                onChange={(e) => setTo(e.target.value)} disabled={saving} aria-label="Return date" />
            </div>
          </Field>
        )}

        {/* ── What it comes to ─────────────────────────── */}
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

        {/* ── Finance ──────────────────────────────────── */}
        {financeOffered && (
          <div className="field">
            <label className="check">
              <input type="checkbox" checked={wantsFinance} onChange={(e) => setWantsFinance(e.target.checked)} disabled={saving} />
              <span>
                <strong>I would like finance</strong><br />
                <span className="hint">{dealership.name} will send a decision in principle — no credit check yet.</span>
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
        {(options.deposit || options.full) && (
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
                  title={`Pay a ${money(deposit)} deposit`}
                  note={rent ? 'Holds the car for your dates.' : 'Takes it off sale while you arrange the rest.'}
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

        <Field label="Anything we should know?" hint="Part exchange, collection date, questions — optional.">
          <textarea className="input" value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="I have a 2016 Focus to part exchange…" disabled={saving} style={{ minHeight: 60 }} />
        </Field>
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
