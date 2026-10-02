import { useState, useEffect } from 'react';
import { Spinner, toast } from '../components/Ui';
import { ITag, IKey, ICheck, ICar } from '../components/Icons';
import PhotoUploader from '../components/PhotoUploader';
import VideoUploader from '../components/VideoUploader';
import BlockedDates from './BlockedDates';
import { uploadPhoto, uploadVideo, videoUploadsEnabled, LIVE } from '../backend';
import { money, symbolFor } from '../lib/money';
import { rentalQuote, financeQuote } from '../lib/pricing';
import { planFor } from '../lib/plans';
import { distanceUnit } from '../lib/format';

// The names Nigerian buyers search by (Jiji's list), then the older British
// ones, kept so cars already listed under them still match their own type.
// How firm the price is, in the words Nigerian listings use.
const PRICE_TERMS = [['', "Don't say"], ['negotiable', 'Negotiable'], ['slightly', 'Slightly negotiable'], ['fixed', 'Fixed price']];

const BODY = ['Sedan', 'SUV', 'Crossover', 'Hatchback', 'Pickup', 'Bus', 'Van', 'Wagon', 'Coupe', 'Convertible',
  'Sports', 'Muscle', 'Truck', 'Compact', 'Saloon', 'Estate'];
const FUEL = ['Petrol', 'Diesel', 'Hybrid', 'Electric', 'Plug-in Hybrid'];
const TRANS = ['Automatic', 'Manual', 'CVT', 'Semi-Automatic'];
const CONDITION = ['Used', 'Nearly new', 'New', 'Certified pre-owned'];

const blank = {
  name: '', brand: '', year: '', bodyType: 'Saloon', condition: 'Used',
  colour: '', doors: '', engine: '', reg: '', owners: '', serviceHistory: '',
  mileage: '', fuelType: 'Petrol', transmission: 'Automatic', seats: '5',
  features: '', featured: false, highDemand: false,

  forSale: true, price: '', wasPrice: '', warrantyMonths: '', financeAvailable: true, priceTerms: null,
  stock: '1', description: '', images: [], video: '',

  forRent: false, dailyRate: '', weeklyRate: '', monthlyRate: '',
  securityDeposit: '', mileageAllowance: '', minDays: '', maxDays: '', minAge: '', insuranceIncluded: true,
  rentStock: '', rentDescription: '', rentImages: [], rentVideo: '',
};

/**
 * One car, two listings.
 *
 * Sale and hire were sharing a stock count, a description, a set of photos
 * and a video, which is wrong in every direction: two on the forecourt and
 * four in the hire fleet is two numbers, the shots you sell with are not the
 * shots you hire with, and what you write about buying a car is not what you
 * write about taking it away for a weekend. The specs belong to the car and
 * are entered once; everything an offer decides for itself lives under that
 * offer's own tab and cannot touch the other one.
 *
 * Empty hire content falls back to the sale side (see lib/offer.js), so a
 * dealer who wants one set of everything carries on as before.
 */
export default function VehicleForm({ initial, dealership, modes, onSave, onCancel }) {
  const currency = dealership?.currency || 'USD';
  const sym = symbolFor(currency);
  const plan = planFor(dealership);
  // Video files only when the platform allows them; a link always works.
  const [videoFiles, setVideoFiles] = useState(false);
  useEffect(() => {
    let live = true;
    if (LIVE) videoUploadsEnabled().then((on) => { if (live) setVideoFiles(on); }).catch(() => {});
    return () => { live = false; };
  }, []);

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
      rentStock: initial?.rentStock ?? '',
      rentDescription: initial?.rentDescription ?? '',
      rentVideo: initial?.rentVideo ?? '',
      features: Array.isArray(initial?.features) ? initial.features.join(', ') : '',
      images: Array.isArray(initial?.images) ? initial.images : [],
      rentImages: Array.isArray(initial?.rentImages) ? initial.rentImages : [],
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
  const [pane, setPane] = useState(() => {
    if (modes.sale) return 'vehicle';
    return 'vehicle';
  });

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Required';
    if (!form.year || Number(form.year) < 1950 || Number(form.year) > 2100) e.year = 'Enter a real year';
    if (!form.forSale && !form.forRent) e.offer = 'A vehicle has to be for sale, for hire, or both';
    if (form.forSale && (form.stock === '' || Number(form.stock) < 0)) e.stock = 'Enter 0 or more';
    if (form.forRent && form.rentStock !== '' && Number(form.rentStock) < 0) e.rentStock = 'Enter 0 or more';
    if (form.forSale && !form.price) e.price = 'Sale price required';
    if (form.forRent && !form.dailyRate) e.dailyRate = 'A daily rate is required. The week and month rates are optional';
    if (form.forSale && form.wasPrice && Number(form.wasPrice) <= Number(form.price)) {
      e.wasPrice = 'The old price should be higher than the new one';
    }
    if (form.forRent && form.maxDays && form.minDays && Number(form.maxDays) < Number(form.minDays)) {
      e.maxDays = 'Should be at or above the minimum hire';
    }
    setErrors(e);
    // Send them to the tab holding the problem rather than a silent failure.
    if (e.price || e.wasPrice || e.stock) setPane('sale');
    else if (e.dailyRate || e.maxDays || e.rentStock) setPane('hire');
    else if (e.name || e.year) setPane('vehicle');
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
        features: form.features.split(',').map((s) => s.trim()).filter(Boolean),
        featured: Boolean(form.featured),
        highDemand: Boolean(form.highDemand),

        // ── The sale listing ──
        forSale: Boolean(form.forSale),
        price: form.forSale ? num(form.price) : null,
        wasPrice: form.forSale ? num(form.wasPrice) : null,
        warrantyMonths: form.forSale ? num(form.warrantyMonths) : null,
        financeAvailable: form.forSale ? Boolean(form.financeAvailable) : false,
        priceTerms: form.priceTerms || null,
        stock: Number(form.stock) || 0,
        description: form.description.trim(),
        images: form.images,
        video: plan.video ? (form.video || null) : null,

        // ── The hire listing ──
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
        rentStock: form.forRent ? num(form.rentStock) : null,
        rentDescription: form.forRent ? form.rentDescription.trim() : null,
        rentImages: form.forRent ? form.rentImages : null,
        rentVideo: form.forRent && plan.video ? (form.rentVideo || null) : null,
      });
    } catch (err) {
      toast(`Save failed: ${err.message}`, 'error');
      setSaving(false);
    }
  };

  const saleStock = Number(form.stock);
  const hireStock = form.rentStock === '' ? saleStock : Number(form.rentStock);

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

  const tabs = [
    { id: 'vehicle', label: 'The vehicle', icon: <ICar /> },
    modes.sale && { id: 'sale', label: 'For sale', icon: <ITag /> },
    modes.rent && { id: 'hire', label: 'For hire', icon: <IKey /> },
  ].filter(Boolean);

  return (
    <form onSubmit={submit} noValidate>
      <div className="form-tabs">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`form-tab${pane === t.id ? ' on' : ''}`}
            onClick={() => setPane(t.id)}
          >
            {t.icon}{t.label}
            {t.id === 'sale' && form.forSale && <span className="form-tab-dot" />}
            {t.id === 'hire' && form.forRent && <span className="form-tab-dot" />}
          </button>
        ))}
      </div>

      {errors.offer && <span className="err" style={{ display: 'block', marginBottom: 12 }}>{errors.offer}</span>}

      {/* ══ The car itself — entered once, true for both listings ══ */}
      {pane === 'vehicle' && (
        <>
          <div className="form-sec">
            <div className="form-sec-h">The vehicle</div>
            <div className="form-sec-s">
              The car, not the offer. Everything here shows on both listings, so it is only typed once.
            </div>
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
                <label className="label">Mileage ({distanceUnit(dealership)})</label>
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
                <label className="label">Plate number / VIN</label>
                <input className="input mono" value={form.reg} onChange={(e) => set('reg', e.target.value)}
                  placeholder="KJA 123 AB" disabled={saving} />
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
                  placeholder={`Full service history, last done at 27,900 ${distanceUnit(dealership)}`} disabled={saving} />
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
                    <span className="hint">Swaps the green “Available” tag for an amber, pulsing one. Use it when stock is nearly gone.</span></span>
                </label>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ══ The sale listing ══ */}
      {pane === 'sale' && (
        <>
          <div className="form-sec">
            <label className="check">
              <input type="checkbox" checked={Boolean(form.forSale)}
                onChange={(e) => set('forSale', e.target.checked)} disabled={saving} />
              <span><strong>List this vehicle for sale</strong><br />
                <span className="hint">A price and a Buy button on the storefront.</span></span>
            </label>
          </div>

          {form.forSale && (
            <>
              <div className="form-sec offer-panel sale">
                <div className="form-sec-h"><ITag />Price and terms</div>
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
                    <label className="label">Price is</label>
                    <select className="input" value={form.priceTerms || ''} disabled={saving}
                      onChange={(e) => set('priceTerms', e.target.value || null)}>
                      {PRICE_TERMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <span className="hint">Shown on the listing, the way buyers expect to see it on Jiji.</span>
                  </div>

                  <div className="field">
                    <label className="label">Warranty (months)</label>
                    <input className="input" type="number" value={form.warrantyMonths}
                      onChange={(e) => set('warrantyMonths', e.target.value)} placeholder="6" disabled={saving} />
                  </div>

                  <div className="field">
                    <label className="label">How many for sale *</label>
                    <input className={`input${errors.stock ? ' bad' : ''}`} type="number" min="0" value={form.stock}
                      onChange={(e) => set('stock', e.target.value)} disabled={saving} />
                    {errors.stock ? <span className="err">{errors.stock}</span> : (
                      <span className="hint">
                        {saleStock > 0
                          ? `${saleStock} in stock. One leaves when you confirm an order for it, not when someone enquires.`
                          : 'Shoppers see “Sold out”.'}
                      </span>
                    )}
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

                  <div className="field full">
                    <label className="label">Description</label>
                    <textarea className="input" value={form.description} onChange={(e) => set('description', e.target.value)}
                      placeholder="What makes this one worth buying?" disabled={saving} />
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

              <div className="form-sec">
                <div className="form-sec-h">Photos for the sale listing</div>
                <div className="form-sec-s">The cover shot does most of the selling. Drag to reorder.</div>
                <PhotoUploader
                  photos={form.images}
                  onChange={(images) => set('images', images)}
                  onUpload={(file, card) => uploadPhoto(dealership.id, file, card)}
                  max={plan.photos || 8}
                  disabled={saving}
                />
              </div>

              <div className="form-sec">
                <div className="form-sec-h">Walkaround video</div>
                {plan.video ? (
                  <>
                    <div className="form-sec-s">A link, or a short upload: the one thing a photo can't show.</div>
                    <VideoUploader
                      video={form.video}
                      onChange={(video) => set('video', video)}
                      onUpload={LIVE && videoFiles ? (file) => uploadVideo(dealership.id, file) : undefined}
                      disabled={saving}
                    />
                  </>
                ) : (
                  <div className="form-sec-s">Available on Growth and above. Upgrade in Plan &amp; billing to add one.</div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* ══ The hire listing ══ */}
      {pane === 'hire' && (
        <>
          <div className="form-sec">
            <label className="check">
              <input type="checkbox" checked={Boolean(form.forRent)}
                onChange={(e) => set('forRent', e.target.checked)} disabled={saving} />
              <span><strong>List this vehicle for hire</strong><br />
                <span className="hint">A rate card and a date picker on the storefront.</span></span>
            </label>
          </div>

          {form.forRent && (
            <>
              <div className="form-sec offer-panel rent">
                <div className="form-sec-h"><IKey />Rates and terms</div>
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

                  {/* A car only for hire has no sale panel, so its price note lives here. */}
                  {!form.forSale && (
                  <div className="field">
                    <label className="label">Price is</label>
                    <select className="input" value={form.priceTerms || ''} disabled={saving}
                      onChange={(e) => set('priceTerms', e.target.value || null)}>
                      {PRICE_TERMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <span className="hint">Shown on the listing, the way buyers expect to see it on Jiji.</span>
                  </div>
                  )}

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
                    <label className="label">How many in the hire fleet</label>
                    <input className={`input${errors.rentStock ? ' bad' : ''}`} type="number" min="0" value={form.rentStock}
                      onChange={(e) => set('rentStock', e.target.value)}
                      placeholder={String(saleStock || 0)} disabled={saving} />
                    {errors.rentStock ? <span className="err">{errors.rentStock}</span> : (
                      <span className="hint">
                        {form.rentStock === ''
                          ? `Blank uses the sale count (${saleStock || 0}). Set it if you hold a different number for hire.`
                          : `${hireStock} bookable at a time, separately from the ${saleStock || 0} for sale.`}
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label className="label">Security deposit ({sym})</label>
                    <input className="input" type="number" value={form.securityDeposit}
                      onChange={(e) => set('securityDeposit', e.target.value)}
                      placeholder={dealership?.rentalDeposit ? String(dealership.rentalDeposit) : '250'} disabled={saving} />
                    <span className="hint">Blank uses your storefront default.</span>
                  </div>

                  <div className="field">
                    <label className="label">{distanceUnit(dealership) === 'km' ? 'Kilometres' : 'Miles'} per day</label>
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
                      : <span className="hint">Blank means no limit. You can't predict every long-term hire.</span>}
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

                  <div className="field full">
                    <label className="label">Description for hire</label>
                    <textarea className="input" value={form.rentDescription}
                      onChange={(e) => set('rentDescription', e.target.value)}
                      placeholder="What is it like to live with for a weekend?" disabled={saving} />
                    <span className="hint">Leave this blank and the hire listing uses the sale description.</span>
                  </div>
                </div>

                {weekQuote && (
                  <div className="quote-strip">
                    <ICheck />
                    <span>
                      A seven-day hire quotes <strong>{money(weekQuote.subtotal, { currency })}</strong>
                      {weekQuote.saved > 0 && <>, which is {money(weekQuote.saved, { currency })} less than seven days at the daily rate</>}.
                    </span>
                  </div>
                )}
              </div>

              <div className="form-sec">
                <div className="form-sec-h">Photos for the hire listing</div>
                <div className="form-sec-s">
                  Leave this empty and the hire listing shows the sale photos. Add any and it shows only these.
                </div>
                <PhotoUploader
                  photos={form.rentImages}
                  onChange={(rentImages) => set('rentImages', rentImages)}
                  onUpload={(file, card) => uploadPhoto(dealership.id, file, card)}
                  max={plan.photos || 8}
                  disabled={saving}
                />
              </div>

              <div className="form-sec">
                <div className="form-sec-h">Walkaround video for hire</div>
                {plan.video ? (
                  <>
                    <div className="form-sec-s">Blank uses the sale listing's video, if it has one.</div>
                    <VideoUploader
                      video={form.rentVideo}
                      onChange={(rentVideo) => set('rentVideo', rentVideo)}
                      onUpload={LIVE && videoFiles ? (file) => uploadVideo(dealership.id, file) : undefined}
                      disabled={saving}
                    />
                  </>
                ) : (
                  <div className="form-sec-s">Available on Growth and above. Upgrade in Plan &amp; billing to add one.</div>
                )}
              </div>

              {initial?.id && (
                <div className="form-sec">
                  <BlockedDates vehicleId={initial.id} />
                </div>
              )}
            </>
          )}
        </>
      )}

      <div className="form-acts">
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <><Spinner size={14} />Saving…</> : initial ? 'Save changes' : 'Add vehicle'}
        </button>
      </div>
    </form>
  );
}
