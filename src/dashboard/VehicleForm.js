import { useState } from 'react';
import { Spinner, toast } from '../components/Ui';
import { ITag, IKey, ICheck } from '../components/Icons';
import PhotoUploader from '../components/PhotoUploader';
import VideoUploader from '../components/VideoUploader';
import BlockedDates from './BlockedDates';
import { uploadPhoto, uploadVideo, LIVE } from '../backend';
import { money, symbolFor } from '../lib/money';
import { rentalQuote, financeQuote } from '../lib/pricing';
import { planFor } from '../lib/plans';

const BODY = ['Saloon', 'Hatchback', 'SUV', 'Estate', 'Coupe', 'Convertible', 'Muscle', 'Sports', 'Truck', 'Van', 'Compact'];
const FUEL = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'Plug-in Hybrid'];
const TRANS = ['Automatic', 'Manual', 'CVT', 'Semi-Automatic'];
const CONDITION = ['Used', 'Nearly new', 'New', 'Certified pre-owned'];

const blank = {
  name: '', brand: '', year: '', bodyType: 'Saloon', condition: 'Used',
  colour: '', doors: '', engine: '', reg: '', owners: '', serviceHistory: '',
  mileage: '', fuelType: 'Petrol', transmission: 'Automatic', seats: '5',
  stock: '1', description: '', features: '', images: [],
  featured: false, highDemand: false,

  forSale: true, price: '', wasPrice: '', warrantyMonths: '', financeAvailable: true,

  forRent: false, dailyRate: '', weeklyRate: '', monthlyRate: '',
  securityDeposit: '', mileageAllowance: '', minDays: '', maxDays: '', minAge: '', insuranceIncluded: true,
  video: '',
};

/**
 * A vehicle can be for sale, in the hire fleet, or both, and the two sides are
 * priced and governed separately — a car on the forecourt at £24,500 might also
 * go out at £95 a day with its own deposit and mileage cap. Each offer gets its
 * own panel, and switching one off hides its fields entirely rather than
 * leaving a blank the dealer has to guess about.
 */
export default function VehicleForm({ initial, dealership, modes, onSave, onCancel }) {
  const currency = dealership?.currency || 'USD';
  const sym = symbolFor(currency);
  const plan = planFor(dealership);

  const [form, setForm] = useState(() => {
    const seeded = {
      ...blank,
      ...initial,
      price: initial?.price ?? '',
      wasPrice: initial?.wasPrice ?? '',
      warrantyMonths: initial?.warrantyMonths ?? '',
      dailyRate: initial?.dailyRate ?? '',
      weeklyRate: initial?.weeklyRate ?? '',
      monthlyRate: initial?.monthlyRate ?? '',
      securityDeposit: initial?.securityDeposit ?? '',
      mileageAllowance: initial?.mileageAllowance ?? '',
      minDays: initial?.minDays ?? '',
      maxDays: initial?.maxDays ?? '',
      minAge: initial?.minAge ?? '',
      video: initial?.video ?? '',
      year: initial?.year ?? '',
      mileage: initial?.mileage ?? '',
      doors: initial?.doors ?? '',
      owners: initial?.owners ?? '',
      seats: initial?.seats ?? '5',
      stock: initial?.stock ?? '1',
      features: Array.isArray(initial?.features) ? initial.features.join(', ') : '',
      images: Array.isArray(initial?.images) ? initial.images : [],
    };
    if (initial) {
      // Rows created before sale/rent were explicit: infer from the prices.
      seeded.forSale = initial.forSale ?? initial.price != null;
      seeded.forRent = initial.forRent ?? initial.dailyRate != null;
    } else {
      seeded.forSale = Boolean(modes.sale);
      seeded.forRent = Boolean(modes.rent) && !modes.sale;
    }
    return seeded;
  });

  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Required';
    if (!form.year || Number(form.year) < 1950 || Number(form.year) > 2100) e.year = 'Enter a real year';
    if (form.stock === '' || Number(form.stock) < 0) e.stock = 'Enter 0 or more';
    if (!form.forSale && !form.forRent) e.offer = 'A vehicle has to be for sale, for hire, or both';
    if (form.forSale && !form.price) e.price = 'Sale price required';
    if (form.forRent && !form.dailyRate) e.dailyRate = 'A daily rate is required — the week and month rates are optional';
    if (form.forSale && form.wasPrice && Number(form.wasPrice) <= Number(form.price)) {
      e.wasPrice = 'The old price should be higher than the new one';
    }
    if (form.forRent && form.maxDays && form.minDays && Number(form.maxDays) < Number(form.minDays)) {
      e.maxDays = 'Should be at or above the minimum hire';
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
        condition: form.condition,
        colour: form.colour.trim(),
        doors: num(form.doors),
        engine: form.engine.trim(),
        reg: form.reg.trim(),
        owners: num(form.owners),
        serviceHistory: form.serviceHistory.trim(),
        mileage: Number(form.mileage) || 0,
        fuelType: form.fuelType,
        transmission: form.transmission,
        seats: Number(form.seats) || 5,
        stock: Number(form.stock),
        description: form.description.trim(),
        features: form.features.split(',').map((s) => s.trim()).filter(Boolean),
        images: form.images,
        featured: Boolean(form.featured),
        highDemand: Boolean(form.highDemand),

        forSale: Boolean(form.forSale),
        price: form.forSale ? num(form.price) : null,
        wasPrice: form.forSale ? num(form.wasPrice) : null,
        warrantyMonths: form.forSale ? num(form.warrantyMonths) : null,
        financeAvailable: form.forSale ? Boolean(form.financeAvailable) : false,

        forRent: Boolean(form.forRent),
        dailyRate: form.forRent ? num(form.dailyRate) : null,
        weeklyRate: form.forRent ? num(form.weeklyRate) : null,
        monthlyRate: form.forRent ? num(form.monthlyRate) : null,
        securityDeposit: form.forRent ? num(form.securityDeposit) : null,
        mileageAllowance: form.forRent ? num(form.mileageAllowance) : null,
        minDays: form.forRent ? num(form.minDays) : null,
        maxDays: form.forRent ? num(form.maxDays) : null,
        minAge: form.forRent ? num(form.minAge) : null,
        insuranceIncluded: form.forRent ? Boolean(form.insuranceIncluded) : null,

        video: plan.video ? (form.video || null) : null,
      });
    } catch (err) {
      toast(`Save failed: ${err.message}`, 'error');
      setSaving(false);
    }
  };

  const stock = Number(form.stock);
  const rentOnly = form.forRent && !form.forSale;
  const stockHint = form.stock === '' ? 'How many you hold. Shoppers never see this number.'
    : stock > 0
      ? `${stock} held. A car leaves the storefront when you confirm an order for it${
        form.forRent ? ', or for the dates a booking covers' : ''} — not when someone enquires.`
      : `Shoppers see "${rentOnly ? 'Not in the fleet' : 'Sold out'}"`;

  // Live previews, so the dealer sees the same sums the customer will.
  const weekQuote = form.forRent && form.dailyRate
    ? rentalQuote({
      dailyRate: num(form.dailyRate), weeklyRate: num(form.weeklyRate), monthlyRate: num(form.monthlyRate),
    }, 7)
    : null;

  const finance = form.forSale && form.price && form.financeAvailable && dealership?.financeEnabled
    ? financeQuote({
      price: Number(form.price),
      deposit: Math.round((Number(form.price) * (dealership.financeDepositPct || 10)) / 100),
      apr: dealership.financeApr,
      months: (dealership.financeTerms || [48])[Math.min(2, (dealership.financeTerms || [48]).length - 1)],
    })
    : null;

  return (
    <form onSubmit={submit} noValidate>
      {/* ── Photos ─────────────────────────────────────────── */}
      <div className="form-sec">
        <div className="form-sec-h">Photos</div>
        <div className="form-sec-s">The cover shot does most of the selling. Drag to reorder.</div>
        <PhotoUploader
          photos={form.images}
          onChange={(images) => set('images', images)}
          onUpload={(file) => uploadPhoto(dealership.id, file)}
          disabled={saving}
        />
      </div>

      {/* ── Video ──────────────────────────────────────────── */}
      <div className="form-sec">
        <div className="form-sec-h">Walkaround video</div>
        {plan.video ? (
          <>
            <div className="form-sec-s">A link, or a short upload — this is the one thing a photo can't show.</div>
            <VideoUploader
              video={form.video}
              onChange={(video) => set('video', video)}
              onUpload={LIVE ? (file) => uploadVideo(dealership.id, file) : undefined}
              disabled={saving}
            />
          </>
        ) : (
          <div className="form-sec-s">Available on Growth and above — upgrade in Plan &amp; billing to add one.</div>
        )}
      </div>

      {/* ── The car ────────────────────────────────────────── */}
      <div className="form-sec">
        <div className="form-sec-h">The vehicle</div>
        <div className="fgrid">
          <div className="field">
            <label className="label">Vehicle name *</label>
            <input className={`input${errors.name ? ' bad' : ''}`} value={form.name}
              onChange={(e) => set('name', e.target.value)} placeholder="BMW 3 Series 320d" disabled={saving} />
            {errors.name && <span className="err">{errors.name}</span>}
          </div>

          <div className="field">
            <label className="label">Make</label>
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
            <label className="label">Condition</label>
            <select className="input" value={form.condition} onChange={(e) => set('condition', e.target.value)} disabled={saving}>
              {CONDITION.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>

          <div className="field">
            <label className="label">Body type</label>
            <select className="input" value={form.bodyType} onChange={(e) => set('bodyType', e.target.value)} disabled={saving}>
              {BODY.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>

          <div className="field">
            <label className="label">Colour</label>
            <input className="input" value={form.colour} onChange={(e) => set('colour', e.target.value)}
              placeholder="Mineral Grey" disabled={saving} />
          </div>

          <div className="field">
            <label className="label">Mileage</label>
            <input className="input" type="number" value={form.mileage}
              onChange={(e) => set('mileage', e.target.value)} placeholder="28400" disabled={saving} />
          </div>

          <div className="field">
            <label className="label">Engine</label>
            <input className="input" value={form.engine} onChange={(e) => set('engine', e.target.value)}
              placeholder="2.0L TDI 190hp" disabled={saving} />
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
            <label className="label">Doors</label>
            <input className="input" type="number" value={form.doors}
              onChange={(e) => set('doors', e.target.value)} placeholder="5" disabled={saving} />
          </div>

          <div className="field">
            <label className="label">Seats</label>
            <input className="input" type="number" value={form.seats}
              onChange={(e) => set('seats', e.target.value)} disabled={saving} />
          </div>

          <div className="field">
            <label className="label">Registration / VIN</label>
            <input className="input mono" value={form.reg} onChange={(e) => set('reg', e.target.value)}
              placeholder="LS21 XKT" disabled={saving} />
            <span className="hint">Shown on the listing so buyers can run their own check.</span>
          </div>

          <div className="field">
            <label className="label">Previous owners</label>
            <input className="input" type="number" value={form.owners}
              onChange={(e) => set('owners', e.target.value)} placeholder="2" disabled={saving} />
          </div>

          <div className="field full">
            <label className="label">Service history</label>
            <input className="input" value={form.serviceHistory} onChange={(e) => set('serviceHistory', e.target.value)}
              placeholder="Full main-dealer history, last stamped at 27,900 miles" disabled={saving} />
          </div>
        </div>
      </div>

      {/* ── How it is offered ──────────────────────────────── */}
      <div className="form-sec">
        <div className="form-sec-h">How you offer this vehicle</div>
        <div className="form-sec-s">Sale and hire are priced separately. Turn on either, or both.</div>

        <div className="offer-picks">
          {modes.sale && (
            <button type="button" className={`offer-pick${form.forSale ? ' on' : ''}`}
              onClick={() => set('forSale', !form.forSale)} disabled={saving} aria-pressed={form.forSale}>
              <span className="offer-pick-ic"><ITag /></span>
              <span>
                <strong>For sale</strong>
                <span className="hint">A price and a Buy button.</span>
              </span>
              {form.forSale && <ICheck />}
            </button>
          )}
          {modes.rent && (
            <button type="button" className={`offer-pick${form.forRent ? ' on' : ''}`}
              onClick={() => set('forRent', !form.forRent)} disabled={saving} aria-pressed={form.forRent}>
              <span className="offer-pick-ic"><IKey /></span>
              <span>
                <strong>For hire</strong>
                <span className="hint">A rate card and a date picker.</span>
              </span>
              {form.forRent && <ICheck />}
            </button>
          )}
        </div>
        {errors.offer && <span className="err">{errors.offer}</span>}
      </div>

      {/* ── Sale terms ─────────────────────────────────────── */}
      {form.forSale && (
        <div className="form-sec offer-panel sale">
          <div className="form-sec-h"><ITag />Sale</div>

          <div className="fgrid">
            <div className="field">
              <label className="label">Sale price ({sym}) *</label>
              <input className={`input${errors.price ? ' bad' : ''}`} type="number" value={form.price}
                onChange={(e) => set('price', e.target.value)} placeholder="24500" disabled={saving} />
              {errors.price && <span className="err">{errors.price}</span>}
            </div>

            <div className="field">
              <label className="label">Was ({sym})</label>
              <input className={`input${errors.wasPrice ? ' bad' : ''}`} type="number" value={form.wasPrice}
                onChange={(e) => set('wasPrice', e.target.value)} placeholder="26000" disabled={saving} />
              {errors.wasPrice ? <span className="err">{errors.wasPrice}</span>
                : <span className="hint">Set this and the listing shows the old price struck through.</span>}
            </div>

            <div className="field">
              <label className="label">Warranty (months)</label>
              <input className="input" type="number" value={form.warrantyMonths}
                onChange={(e) => set('warrantyMonths', e.target.value)} placeholder="6" disabled={saving} />
            </div>

            <div className="field full">
              <label className="check">
                <input type="checkbox" checked={Boolean(form.financeAvailable)}
                  onChange={(e) => set('financeAvailable', e.target.checked)} disabled={saving} />
                <span>
                  <strong>Offer finance on this one</strong><br />
                  <span className="hint">
                    {dealership?.financeEnabled
                      ? `Buyers see a monthly figure at ${dealership.financeApr}% APR and can apply from the listing.`
                      : 'Turn finance on in Storefront settings first, then buyers see a monthly figure here.'}
                  </span>
                </span>
              </label>
            </div>
          </div>

          {finance && (
            <div className="quote-strip">
              <ICheck />
              <span>
                Buyers will see <strong>{money(finance.monthly, { currency, cents: true })}/month</strong> over{' '}
                {finance.months} months with {money(finance.deposit, { currency })} down, at {finance.apr}% APR.
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Hire terms ─────────────────────────────────────── */}
      {form.forRent && (
        <div className="form-sec offer-panel rent">
          <div className="form-sec-h"><IKey />Hire</div>
          <div className="form-sec-s">
            Fill in the week and month rates and customers automatically get the cheaper tier on longer hires.
          </div>

          <div className="fgrid">
            <div className="field">
              <label className="label">Per day ({sym}) *</label>
              <input className={`input${errors.dailyRate ? ' bad' : ''}`} type="number" value={form.dailyRate}
                onChange={(e) => set('dailyRate', e.target.value)} placeholder="89" disabled={saving} />
              {errors.dailyRate && <span className="err">{errors.dailyRate}</span>}
            </div>

            <div className="field">
              <label className="label">Per week ({sym})</label>
              <input className="input" type="number" value={form.weeklyRate}
                onChange={(e) => set('weeklyRate', e.target.value)}
                placeholder={form.dailyRate ? String(Math.round(Number(form.dailyRate) * 6.2)) : '550'} disabled={saving} />
              <span className="hint">About six days' money for seven days' hire.</span>
            </div>

            <div className="field">
              <label className="label">Per month ({sym})</label>
              <input className="input" type="number" value={form.monthlyRate}
                onChange={(e) => set('monthlyRate', e.target.value)}
                placeholder={form.dailyRate ? String(Math.round(Number(form.dailyRate) * 22)) : '1950'} disabled={saving} />
            </div>

            <div className="field">
              <label className="label">Security deposit ({sym})</label>
              <input className="input" type="number" value={form.securityDeposit}
                onChange={(e) => set('securityDeposit', e.target.value)}
                placeholder={dealership?.rentalDeposit ? String(dealership.rentalDeposit) : '250'} disabled={saving} />
              <span className="hint">Blank uses your storefront default.</span>
            </div>

            <div className="field">
              <label className="label">Mileage per day</label>
              <input className="input" type="number" value={form.mileageAllowance}
                onChange={(e) => set('mileageAllowance', e.target.value)}
                placeholder={dealership?.rentalMileage ? String(dealership.rentalMileage) : '200'} disabled={saving} />
            </div>

            <div className="field">
              <label className="label">Minimum hire (days)</label>
              <input className="input" type="number" value={form.minDays}
                onChange={(e) => set('minDays', e.target.value)}
                placeholder={String(dealership?.rentalMinDays || 1)} disabled={saving} />
            </div>

            <div className="field">
              <label className="label">Maximum hire (days)</label>
              <input className={`input${errors.maxDays ? ' bad' : ''}`} type="number" value={form.maxDays}
                onChange={(e) => set('maxDays', e.target.value)}
                placeholder={dealership?.rentalMaxDays ? String(dealership.rentalMaxDays) : 'No limit'} disabled={saving} />
              {errors.maxDays
                ? <span className="err">{errors.maxDays}</span>
                : <span className="hint">Blank means no limit — you can't predict every long-term hire.</span>}
            </div>

            <div className="field">
              <label className="label">Minimum driver age</label>
              <input className="input" type="number" value={form.minAge}
                onChange={(e) => set('minAge', e.target.value)}
                placeholder={String(dealership?.rentalMinAge || 21)} disabled={saving} />
            </div>

            <div className="field full">
              <label className="check">
                <input type="checkbox" checked={Boolean(form.insuranceIncluded)}
                  onChange={(e) => set('insuranceIncluded', e.target.checked)} disabled={saving} />
                <span><strong>Insurance included in the rate</strong><br />
                  <span className="hint">Off means the customer arranges their own, and the listing says so.</span></span>
              </label>
            </div>
          </div>

          {initial?.id && <BlockedDates vehicleId={initial.id} />}

          {weekQuote && (
            <div className="quote-strip">
              <ICheck />
              <span>
                A seven-day hire quotes <strong>{money(weekQuote.subtotal, { currency })}</strong>
                {weekQuote.saved > 0 && <> — {money(weekQuote.saved, { currency })} less than seven days at the daily rate</>}.
              </span>
            </div>
          )}
        </div>
      )}

      {/* ── Stock and story ────────────────────────────────── */}
      <div className="form-sec">
        <div className="form-sec-h">Stock and description</div>
        <div className="fgrid">
          <div className="field">
            <label className="label">Stock *</label>
            <input className={`input${errors.stock ? ' bad' : ''}`} type="number" min="0" value={form.stock}
              onChange={(e) => set('stock', e.target.value)} disabled={saving} />
            {errors.stock ? <span className="err">{errors.stock}</span> : <span className="hint">{stockHint}</span>}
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
