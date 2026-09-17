import { useState, useEffect, useCallback } from 'react';
import { IClose, ICheck, IHeart, IShield, IKey, ICal, ICard, ITag } from '../components/Icons';
import Availability, { isOut } from '../components/Availability';
import { miles } from '../lib/format';
import { moneyIn } from '../lib/money';
import { rateCard, rentalTerms, financeQuote, depositDue, saleActions } from '../lib/pricing';
import { planFor } from '../lib/plans';
import { videoEmbedUrl } from '../lib/video';

const IFuelPolicy = () => <ICheck />;

export default function VehicleDetail({
  vehicle, dealership, mode, held = 0, isOwner, isFav, onFav, onAct, onClose,
}) {
  const [i, setI] = useState(0);
  const images = vehicle.images || [];
  const out = isOut(vehicle, held);
  const can = saleActions(dealership, vehicle);
  const rent = mode === 'rent';
  const money = moneyIn(dealership?.currency);

  const prev = useCallback(() => setI((n) => (n - 1 + images.length) % images.length), [images.length]);
  const next = useCallback(() => setI((n) => (n + 1) % images.length), [images.length]);

  useEffect(() => {
    const h = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && images.length > 1) prev();
      if (e.key === 'ArrowRight' && images.length > 1) next();
    };
    window.addEventListener('keydown', h);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prevOverflow; };
  }, [onClose, prev, next, images.length]);

  const specs = [
    ['Year', vehicle.year],
    ['Body', vehicle.bodyType],
    ['Mileage', miles(vehicle.mileage)],
    ['Transmission', vehicle.transmission],
    ['Fuel', vehicle.fuelType],
    ['Seats', vehicle.seats],
    vehicle.doors ? ['Doors', vehicle.doors] : null,
    vehicle.colour ? ['Colour', vehicle.colour] : null,
    vehicle.engine ? ['Engine', vehicle.engine] : null,
    !rent && vehicle.condition ? ['Condition', vehicle.condition] : null,
    !rent && vehicle.owners ? ['Owners', vehicle.owners] : null,
    !rent && vehicle.reg ? ['Reg / VIN', vehicle.reg] : null,
  ].filter(Boolean);

  const reduced = !rent && vehicle.wasPrice > 0 && vehicle.wasPrice > vehicle.price;
  const card = rent ? rateCard(vehicle) : [];
  const terms = rent ? rentalTerms(vehicle, dealership) : null;

  return (
    <>
      <div className="detail-scrim" onClick={onClose} />
      <aside className="detail" role="dialog" aria-modal="true" aria-label={vehicle.name}>
        <div className="detail-gal">
          {images.length > 0
            ? <img src={images[i]} alt={`${vehicle.name}, view ${i + 1} of ${images.length}`} />
            : <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><span className="empty-icon">🚗</span></div>}

          <button className="detail-x" onClick={onClose} aria-label="Close"><IClose /></button>

          {images.length > 1 && (
            <>
              <button className="gal-arrow gal-prev" onClick={prev} aria-label="Previous image">‹</button>
              <button className="gal-arrow gal-next" onClick={next} aria-label="Next image">›</button>
              <div className="gal-dots">
                {images.map((_, n) => <span key={n} className={`gal-dot${n === i ? ' on' : ''}`} />)}
              </div>
            </>
          )}
        </div>

        {images.length > 1 && (
          <div className="detail-thumbs">
            {images.map((src, n) => (
              <button key={src + n} className={`thumb${n === i ? ' on' : ''}`} onClick={() => setI(n)}
                aria-label={`Show photo ${n + 1}`}>
                <img src={src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}

        <div className="detail-body">
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <Availability vehicle={vehicle} mode={mode} held={held} />
            {vehicle.featured && <span className="pill pill-accent">Featured</span>}
            <span className="pill pill-grey">{vehicle.bodyType}</span>
            {!rent && vehicle.warrantyMonths > 0 && (
              <span className="pill pill-green">{vehicle.warrantyMonths}-month warranty</span>
            )}
          </div>

          <h2 className="detail-name">{vehicle.name}</h2>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{vehicle.year} · {vehicle.brand}</div>

          <div className="detail-price mono">
            {rent ? money(vehicle.dailyRate) : money(vehicle.price)}
            {rent && <small> / day</small>}
            {reduced && <span className="detail-was">{money(vehicle.wasPrice)}</span>}
          </div>

          {vehicle.description && <p className="detail-desc">{vehicle.description}</p>}

          {/* If their plan no longer includes video, the file stays but stops
              showing — see downgradeConsequences() in lib/plans.js. */}
          {vehicle.video && planFor(dealership).video && (
            <>
              <div className="block-h">Walkaround video</div>
              <div className="video-preview">
                {videoEmbedUrl(vehicle.video)
                  ? <iframe src={videoEmbedUrl(vehicle.video)} title={`${vehicle.name} walkaround`} allowFullScreen />
                  : <video src={vehicle.video} controls />}
              </div>
            </>
          )}

          {/* ── Rate card ─────────────────────────────────── */}
          {rent && card.length > 1 && (
            <>
              <div className="block-h">Rate card</div>
              <div className="rate-card">
                {card.map((r) => (
                  <div className="rate-row" key={r.key}>
                    <span className="rate-k">{r.label}</span>
                    <span className="rate-v mono">{money(r.rate)}</span>
                    <span className="rate-note">
                      {r.days > 1 ? `${money(Math.round(r.perDay))} a day` : 'Standard rate'}
                      {r.saving > 0.02 && <em> · save {Math.round(r.saving * 100)}%</em>}
                    </span>
                  </div>
                ))}
              </div>
              <p className="rate-foot">
                Longer hires are charged at the best rate automatically — pick your dates and the quote does the maths.
              </p>
            </>
          )}

          {rent && terms && (
            <div className="terms-grid">
              {terms.deposit > 0 && <div><span>Security deposit</span><strong>{money(terms.deposit)}</strong></div>}
              {terms.mileage && <div><span>Mileage</span><strong>{terms.mileage} per day</strong></div>}
              <div><span>Minimum hire</span><strong>{terms.minDays} day{terms.minDays !== 1 ? 's' : ''}</strong></div>
              <div><span>Minimum age</span><strong>{terms.minAge}</strong></div>
              <div><span>Insurance</span><strong>{terms.insurance ? 'Included' : 'Bring your own'}</strong></div>
              {dealership?.rentalExcess > 0 && (
                <div><span>Excess</span><strong>{money(dealership.rentalExcess)}</strong></div>
              )}
              {dealership?.rentalCancelHours > 0 && (
                <div>
                  <span>Free cancellation</span>
                  <strong>Up to {dealership.rentalCancelHours}h before</strong>
                </div>
              )}
            </div>
          )}

          {rent && dealership?.rentalFuelPolicy && (
            <p className="detail-note"><IFuelPolicy />{dealership.rentalFuelPolicy}</p>
          )}

          {/* ── Finance ───────────────────────────────────── */}
          {!rent && dealership?.financeEnabled && vehicle.financeAvailable && vehicle.price > 0 && (
            <FinanceBlock vehicle={vehicle} dealership={dealership} money={money} />
          )}

          <div className="spec-grid">
            {specs.map(([k, v]) => (
              <div className="spec-cell" key={k}>
                <div className="spec-k">{k}</div>
                <div className="spec-v">{v}</div>
              </div>
            ))}
          </div>

          {vehicle.serviceHistory && (
            <p className="detail-note"><IShield />{vehicle.serviceHistory}</p>
          )}

          {vehicle.features?.length > 0 && (
            <>
              <div className="block-h">What's included</div>
              <div className="feat-list">
                {vehicle.features.map((f) => <span className="feat" key={f}><ICheck />{f}</span>)}
              </div>
            </>
          )}

          {(rent ? dealership?.rentalTerms : dealership?.saleTerms) && (
            <p className="detail-terms">{rent ? dealership.rentalTerms : dealership.saleTerms}</p>
          )}
        </div>

        <div className="detail-foot">
          <button className={`btn btn-ghost${isFav ? ' on' : ''}`} onClick={() => onFav(vehicle.id)}
            style={{ color: isFav ? 'var(--red)' : undefined }} title={isFav ? 'Saved' : 'Save this one'}>
            <IHeart filled={isFav} />
          </button>

          {isOwner ? (
            <span className="detail-foot-note">This is your own listing.</span>
          ) : out ? (
            <div className="detail-acts">
              <span className="detail-foot-note">
                {rent ? 'Not available on those dates.'
                  : vehicle.stock > 0 ? 'Reserved by another buyer — deals do fall through.'
                  : 'This one has sold.'}
              </span>
              <button className="btn btn-ghost btn-block" onClick={() => onAct(vehicle, 'enquiry')}>
                Ask about it anyway
              </button>
            </div>
          ) : rent ? (
            <button className="btn btn-primary grow" onClick={() => onAct(vehicle, 'rent')}>
              <ICal />Rent now
            </button>
          ) : (
            <div className="detail-acts">
              {can.reserve && (
                <button className="btn btn-primary btn-block" onClick={() => onAct(vehicle, 'reserve')}>
                  <IKey />Reserve · {money(depositDue(dealership, vehicle.price))}
                </button>
              )}
              <div className="detail-acts-row">
                {can.testDrive && (
                  <button className="btn btn-ghost grow" onClick={() => onAct(vehicle, 'test_drive')}>
                    <ICal />Book a test drive
                  </button>
                )}
                <button className="btn btn-ghost grow" onClick={() => onAct(vehicle, 'enquiry')}>
                  <ITag />Enquire
                </button>
              </div>
              {can.finance && (
                <button className="btn btn-ghost btn-block" onClick={() => onAct(vehicle, 'finance')}>
                  <ICard />Apply for finance
                </button>
              )}
              {can.full && (
                <button className={`btn btn-block${can.reserve ? ' btn-ghost' : ' btn-primary'}`} onClick={() => onAct(vehicle, 'full')}>
                  <ICard />Buy outright online
                </button>
              )}
              {can.reserve && (
                <p className="detail-foot-note">
                  {money(depositDue(dealership, vehicle.price))}
                  {dealership.reserveRefundable ? ' refundable' : ''} deposit holds it for{' '}
                  {dealership.reserveHoldHours || 48} hours. The balance is arranged with {dealership.name}.
                </p>
              )}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

/**
 * The calculator every forecourt has on the windscreen card: move the deposit
 * and the term, watch the monthly figure. The representative example underneath
 * is the line a real dealer is required to show, and it keeps the numbers honest.
 */
function FinanceBlock({ vehicle, dealership, money }) {
  const terms = dealership.financeTerms?.length ? dealership.financeTerms : [24, 36, 48, 60];
  const minDeposit = Math.round((vehicle.price * (dealership.financeDepositPct || 10)) / 100);

  const [deposit, setDeposit] = useState(minDeposit);
  const [months, setMonths] = useState(terms[Math.min(2, terms.length - 1)]);

  const quote = financeQuote({ price: vehicle.price, deposit, apr: dealership.financeApr, months });

  return (
    <>
      <div className="block-h">Finance this car</div>
      <div className="finance">
        <div className="finance-figure">
          <span className="finance-monthly mono">{money(quote.monthly, { cents: true })}</span>
          <span className="finance-per">per month</span>
        </div>

        <label className="finance-ctl">
          <span>Deposit <strong className="mono">{money(deposit)}</strong></span>
          <input
            type="range"
            min={minDeposit}
            max={Math.round(vehicle.price * 0.6)}
            step={Math.max(50, Math.round(vehicle.price / 200))}
            value={deposit}
            onChange={(e) => setDeposit(Number(e.target.value))}
            aria-label="Deposit"
          />
        </label>

        <div className="finance-terms">
          {terms.map((t) => (
            <button key={t} type="button" className={`term-btn${t === months ? ' on' : ''}`} onClick={() => setMonths(t)}>
              {t} mo
            </button>
          ))}
        </div>

        <p className="finance-rep">
          Representative example: {money(quote.financed)} borrowed over {quote.months} months at{' '}
          {quote.apr}% APR. {quote.months} payments of {money(quote.monthly, { cents: true })}, total payable{' '}
          {money(quote.totalPayable)}. Subject to status — {dealership.name} will confirm the final figures.
        </p>
      </div>
    </>
  );
}
