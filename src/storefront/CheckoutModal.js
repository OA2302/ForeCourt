import { useState } from 'react';
import { Modal, Field, Spinner, toast } from '../components/Ui';
import { ICheck } from '../components/Icons';
import { money, daysBetween, today, addDays } from '../lib/format';
import { createOrder, createBooking } from '../backend';

/**
 * One modal for both flows. `mode` decides whether we take a payment for a
 * sale or a date range for a rental — the customer fields are identical.
 */
export default function CheckoutModal({ vehicle, dealership, mode, onClose, onDone }) {
  const rent = mode === 'rent';
  const [step, setStep] = useState('form');           // form → done
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(addDays(today(), 3));
  const [errors, setErrors] = useState({});
  const [ref, setRef] = useState('');

  const days = daysBetween(from, to);
  const subtotal = rent ? Number(vehicle.dailyRate || 0) * days : Number(vehicle.price || 0);
  const fee = rent ? Math.round(subtotal * 0.08) : Math.round(subtotal * 0.05);
  const total = subtotal + fee;

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = 'Tell us who to contact';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.email = 'A valid email, please';
    if (rent) {
      if (!from || !to) e.dates = 'Pick both dates';
      else if (new Date(to) <= new Date(from)) e.dates = 'Return date must be after pick-up';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const shared = {
        dealershipId: dealership.id,
        vehicleId: vehicle.id,
        vehicleName: vehicle.name,
        customerName: name.trim(),
        customerEmail: email.trim(),
      };
      const row = rent
        ? await createBooking({ ...shared, from, to, days, total })
        : await createOrder({ ...shared, amount: total });
      setRef(row.id.toUpperCase().slice(-8));
      setStep('done');
      onDone?.();
    } catch (err) {
      const msg = err.message === 'SOLD_OUT' ? 'Someone just bought the last one.'
        : err.message === 'UNAVAILABLE' ? 'That vehicle is no longer available.'
        : err.message;
      toast(msg, 'error');
      setSaving(false);
    }
  };

  if (step === 'done') {
    return (
      <Modal title={rent ? 'Booking requested' : 'Order placed'} onClose={onClose}
        footer={<button className="btn btn-primary btn-block" onClick={onClose}>Done</button>}>
        <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--green-soft)',
            color: 'var(--green)', display: 'grid', placeItems: 'center', margin: '0 auto 16px' }}>
            <ICheck width={26} height={26} />
          </div>
          <div style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {rent ? `${vehicle.name} is reserved` : `${vehicle.name} is yours`}
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 }}>
            {dealership.name} will confirm by email at <strong style={{ color: 'var(--ink-2)' }}>{email}</strong>.
            {rent && ` Pick-up ${from}, return ${to}.`}
          </p>
          <div className="pill pill-grey mono" style={{ marginTop: 14 }}>Reference {ref}</div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={rent ? `Reserve the ${vehicle.name}` : `Buy the ${vehicle.name}`}
      subtitle={rent ? 'No payment now — the dealership confirms availability first.' : 'A deposit reserves it; the dealership contacts you to complete.'}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary grow" onClick={submit} disabled={saving}>
            {saving ? <><Spinner size={14} />Sending…</> : rent ? `Request ${days} day${days !== 1 ? 's' : ''}` : `Place order · ${money(total)}`}
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="Your name" error={errors.name}>
          <input className={`input${errors.name ? ' bad' : ''}`} value={name}
            onChange={(e) => setName(e.target.value)} placeholder="Alex Moreau" disabled={saving} autoFocus />
        </Field>

        <Field label="Email" error={errors.email} hint="We only use this to confirm the request.">
          <input className={`input${errors.email ? ' bad' : ''}`} type="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" disabled={saving} />
        </Field>

        {rent && (
          <Field label="Rental dates" error={errors.dates}>
            <div className="rent-dates">
              <input className="input" type="date" value={from} min={today()}
                onChange={(e) => setFrom(e.target.value)} disabled={saving} aria-label="Pick-up date" />
              <input className="input" type="date" value={to} min={addDays(from, 1)}
                onChange={(e) => setTo(e.target.value)} disabled={saving} aria-label="Return date" />
            </div>
          </Field>
        )}

        <div className="rent-calc">
          {rent ? (
            <div className="calc-row">
              <span>{money(vehicle.dailyRate)} × {days} day{days !== 1 ? 's' : ''}</span>
              <span className="mono">{money(subtotal)}</span>
            </div>
          ) : (
            <div className="calc-row">
              <span>Vehicle price</span>
              <span className="mono">{money(subtotal)}</span>
            </div>
          )}
          <div className="calc-row">
            <span>{rent ? 'Insurance & fees' : 'Taxes & documentation'}</span>
            <span className="mono">{money(fee)}</span>
          </div>
          <div className="calc-row total">
            <span>{rent ? 'Estimated total' : 'Total'}</span>
            <span className="mono">{money(total)}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
