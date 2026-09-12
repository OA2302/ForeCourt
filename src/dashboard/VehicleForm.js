import { useState } from 'react';
import { Spinner, toast } from '../components/Ui';

const BODY = ['Saloon', 'Hatchback', 'SUV', 'Estate', 'Coupe', 'Convertible', 'Muscle', 'Sports', 'Truck', 'Van', 'Compact'];
const FUEL = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'Plug-in Hybrid'];
const TRANS = ['Automatic', 'Manual', 'CVT', 'Semi-Automatic'];

const blank = {
  name: '', brand: '', year: '', bodyType: 'Saloon', price: '', dailyRate: '',
  mileage: '', fuelType: 'Petrol', transmission: 'Automatic', seats: '5',
  stock: '1', description: '', features: '', images: '',
  featured: false, highDemand: false,
};

export default function VehicleForm({ initial, modes, onSave, onCancel }) {
  const [form, setForm] = useState(() => ({
    ...blank,
    ...initial,
    price: initial?.price ?? '',
    dailyRate: initial?.dailyRate ?? '',
    year: initial?.year ?? '',
    mileage: initial?.mileage ?? '',
    seats: initial?.seats ?? '5',
    stock: initial?.stock ?? '1',
    features: Array.isArray(initial?.features) ? initial.features.join(', ') : '',
    images: Array.isArray(initial?.images) ? initial.images.join('\n') : '',
  }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v) => (v === '' || v === null ? null : Number(v));

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Required';
    if (!form.year || Number(form.year) < 1950 || Number(form.year) > 2100) e.year = 'Enter a real year';
    if (form.stock === '' || Number(form.stock) < 0) e.stock = 'Enter 0 or more';
    if (modes.sale && !modes.rent && !form.price) e.price = 'Sale price required';
    if (modes.rent && !modes.sale && !form.dailyRate) e.dailyRate = 'Daily rate required';
    if (modes.sale && modes.rent && !form.price && !form.dailyRate) {
      e.price = 'Set a sale price, a daily rate, or both';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate()) { toast('Check the highlighted fields', 'error'); return; }
    setSaving(true);
    try {
      await onSave({
        name: form.name.trim(),
        brand: form.brand.trim(),
        year: Number(form.year),
        bodyType: form.bodyType,
        price: num(form.price),
        dailyRate: num(form.dailyRate),
        mileage: Number(form.mileage) || 0,
        fuelType: form.fuelType,
        transmission: form.transmission,
        seats: Number(form.seats) || 5,
        stock: Number(form.stock),
        description: form.description.trim(),
        features: form.features.split(',').map((s) => s.trim()).filter(Boolean),
        images: form.images.split('\n').map((s) => s.trim()).filter(Boolean),
        featured: Boolean(form.featured),
        highDemand: Boolean(form.highDemand),
      });
    } catch (err) {
      toast(`Save failed: ${err.message}`, 'error');
      setSaving(false);
    }
  };

  const stock = Number(form.stock);
  const stockHint = form.stock === '' ? 'How many you hold. Shoppers never see this number.'
    : stock > 0
      ? `${stock} in stock — shoppers see "${form.highDemand ? (modes.rent && !modes.sale ? 'Books up fast' : 'Selling fast') : 'Available'}"`
      : `Shoppers see "${modes.rent && !modes.sale ? 'Fully booked' : 'Sold out'}"`;

  return (
    <form onSubmit={submit} noValidate>
      <div className="fgrid">
        <div className="field">
          <label className="label">Vehicle name *</label>
          <input className={`input${errors.name ? ' bad' : ''}`} value={form.name}
            onChange={(e) => set('name', e.target.value)} placeholder="BMW 3 Series 320d" disabled={saving} />
          {errors.name && <span className="err">{errors.name}</span>}
        </div>

        <div className="field">
          <label className="label">Brand</label>
          <input className="input" value={form.brand} onChange={(e) => set('brand', e.target.value)}
            placeholder="BMW" disabled={saving} />
        </div>

        <div className="field">
          <label className="label">Year *</label>
          <input className={`input${errors.year ? ' bad' : ''}`} type="number" value={form.year}
            onChange={(e) => set('year', e.target.value)} placeholder="2021" disabled={saving} />
          {errors.year && <span className="err">{errors.year}</span>}
        </div>

        <div className="field">
          <label className="label">Body type</label>
          <select className="input" value={form.bodyType} onChange={(e) => set('bodyType', e.target.value)} disabled={saving}>
            {BODY.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>

        {modes.sale && (
          <div className="field">
            <label className="label">Sale price ($){modes.rent ? '' : ' *'}</label>
            <input className={`input${errors.price ? ' bad' : ''}`} type="number" value={form.price}
              onChange={(e) => set('price', e.target.value)} placeholder="24500" disabled={saving} />
            {errors.price ? <span className="err">{errors.price}</span>
              : modes.rent ? <span className="hint">Leave blank if this one is rental-only.</span> : null}
          </div>
        )}

        {modes.rent && (
          <div className="field">
            <label className="label">Daily rate ($){modes.sale ? '' : ' *'}</label>
            <input className={`input${errors.dailyRate ? ' bad' : ''}`} type="number" value={form.dailyRate}
              onChange={(e) => set('dailyRate', e.target.value)} placeholder="89" disabled={saving} />
            {errors.dailyRate ? <span className="err">{errors.dailyRate}</span>
              : modes.sale ? <span className="hint">Leave blank if this one is for sale only.</span> : null}
          </div>
        )}

        <div className="field">
          <label className="label">Stock *</label>
          <input className={`input${errors.stock ? ' bad' : ''}`} type="number" min="0" value={form.stock}
            onChange={(e) => set('stock', e.target.value)} disabled={saving} />
          {errors.stock ? <span className="err">{errors.stock}</span> : <span className="hint">{stockHint}</span>}
        </div>

        <div className="field">
          <label className="label">Mileage</label>
          <input className="input" type="number" value={form.mileage}
            onChange={(e) => set('mileage', e.target.value)} placeholder="28400" disabled={saving} />
        </div>

        <div className="field">
          <label className="label">Fuel</label>
          <select className="input" value={form.fuelType} onChange={(e) => set('fuelType', e.target.value)} disabled={saving}>
            {FUEL.map((f) => <option key={f}>{f}</option>)}
          </select>
        </div>

        <div className="field">
          <label className="label">Transmission</label>
          <select className="input" value={form.transmission} onChange={(e) => set('transmission', e.target.value)} disabled={saving}>
            {TRANS.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>

        <div className="field">
          <label className="label">Seats</label>
          <input className="input" type="number" value={form.seats}
            onChange={(e) => set('seats', e.target.value)} disabled={saving} />
        </div>

        <div className="field full">
          <label className="label">Description</label>
          <textarea className="input" value={form.description} onChange={(e) => set('description', e.target.value)}
            placeholder="What makes this one worth a look?" disabled={saving} />
        </div>

        <div className="field full">
          <label className="label">Features</label>
          <input className="input" value={form.features} onChange={(e) => set('features', e.target.value)}
            placeholder="Heated seats, Apple CarPlay, Parking sensors" disabled={saving} />
          <span className="hint">Comma-separated.</span>
        </div>

        <div className="field full">
          <label className="label">Image URLs</label>
          <textarea className="input" value={form.images} onChange={(e) => set('images', e.target.value)}
            placeholder={'https://…/front.jpg\nhttps://…/interior.jpg'} disabled={saving} style={{ minHeight: 72 }} />
          <span className="hint">One per line. The first is the cover shot.</span>
        </div>

        <div className="field full" style={{ gap: 10 }}>
          <label className="check">
            <input type="checkbox" checked={Boolean(form.featured)} onChange={(e) => set('featured', e.target.checked)} disabled={saving} />
            <span><strong>Feature this vehicle</strong><br />
              <span className="hint">Pins it to the top of the storefront with a badge.</span></span>
          </label>
          <label className="check">
            <input type="checkbox" checked={Boolean(form.highDemand)} onChange={(e) => set('highDemand', e.target.checked)} disabled={saving} />
            <span><strong>In high demand</strong><br />
              <span className="hint">Swaps the green “Available” tag for an amber, pulsing one — use it when stock is nearly gone.</span></span>
          </label>
        </div>
      </div>

      <div className="form-acts">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <><Spinner size={14} />Saving…</> : initial ? 'Save changes' : 'Add vehicle'}
        </button>
      </div>
    </form>
  );
}
