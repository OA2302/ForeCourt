import { useState } from 'react';
import { IHeart, IGauge, IGear, IUsers, IFuel } from '../components/Icons';
import { cardSrcSet } from '../lib/image';
import Availability, { isOut } from '../components/Availability';
import { distance } from '../lib/format';
import { moneyIn } from '../lib/money';
import { financeQuote, depositDue, saleActions } from '../lib/pricing';
import WhatsAppLink from './WhatsAppLink';
import { imagesFor, stockFor } from '../lib/offer';
import { makeOf } from '../lib/makes';
import { shortCondition } from '../lib/conditions';

export default function VehicleCard({
  vehicle, dealership, mode, held = 0, mine = false, isOwner, isFav, onFav, onOpen, onAct,
}) {
  const rent = mode === 'rent';
  const out = isOut(vehicle, held, mode);
  const shots = imagesFor(vehicle, mode);
  const shot = shots[0];
  // The make's logo, top right of the photo. One that fails to load leaves
  // the card exactly as it is without one.
  const make = makeOf(vehicle);
  const [logoFailed, setLogoFailed] = useState(false);
  const logo = make && !logoFailed ? make.src : null;
  const money = moneyIn(dealership?.currency);
  const can = saleActions(dealership, vehicle);

  const reduced = !rent && vehicle.wasPrice > 0 && vehicle.wasPrice > vehicle.price;

  // The monthly figure is what buyers actually compare, so it goes on the card.
  const monthly = !rent && can.finance
    ? financeQuote({
      price: vehicle.price,
      deposit: Math.round((vehicle.price * (dealership.financeDepositPct || 10)) / 100),
      apr: dealership.financeApr,
      months: dealership.financeTerms?.[2] || 48,
    }).monthly
    : null;

  // A card in a grid is not the place to guess which one action a shopper
  // wants — enquire, test drive, reserve, finance, buy outright are all live
  // options once the checkout opens. "Buy now" / "Rent now" is the plain,
  // familiar entry point; the form itself asks what they actually want to do.
  const actionLabel = rent ? 'Rent now' : 'Buy now';
  const outLabel = rent ? 'Booked' : stockFor(vehicle, mode) > 0 ? 'Reserved' : 'Sold';

  return (
    <article className={`v-card${out ? ' out' : ''}`}>
      <div className={`v-shot${logo ? ' has-make' : ''}`}>
        {shot
          ? <img className="v-shot-photo" src={shot} alt={vehicle.name} loading="lazy" decoding="async" {...cardSrcSet(shot)} />
          : <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><span className="empty-icon">🚗</span></div>}

        <div className="v-shot-tags">
          {vehicle.featured && !out && <span className="tag tag-featured">Featured</span>}
          {reduced && <span className="tag tag-cut">Exclusive</span>}
          <span className="tag">{vehicle.bodyType}</span>
        </div>

        {/* The make is written under the name already, so to a screen reader this is decoration. */}
        {logo && <img className="v-make" src={logo} alt="" loading="lazy" decoding="async" onError={() => setLogoFailed(true)} />}

        {shots.length > 1 && <span className="v-shot-count">{shots.length} photos</span>}

        <button
          className={`v-fav${isFav ? ' on' : ''}`}
          onClick={(e) => { e.stopPropagation(); onFav(vehicle.id); }}
          aria-label={isFav ? 'Remove from saved' : 'Save this vehicle'}
          aria-pressed={isFav}
        >
          <IHeart filled={isFav} />
        </button>
      </div>

      <div className="v-body">
        <div className="v-top">
          <div style={{ minWidth: 0 }}>
            <h3 className="v-name">{vehicle.name}</h3>
            <div className="v-sub">{vehicle.year} · {vehicle.brand}</div>
          </div>
          <div className="v-price mono">
            {rent ? money(vehicle.dailyRate) : money(vehicle.price)}
            {rent
              ? <small>per day</small>
              : reduced && <small className="was">{money(vehicle.wasPrice)}</small>}
          </div>
        </div>

        <div className="v-specs">
          <span className="v-spec"><IGauge />{distance(vehicle.mileage, dealership)}</span>
          <span className="v-spec"><IGear />{vehicle.transmission}</span>
          <span className="v-spec"><IFuel />{vehicle.fuelType}</span>
          <span className="v-spec"><IUsers />{vehicle.seats}</span>
        </div>

        <div className="v-pillrow">
          <Availability vehicle={vehicle} mode={mode} held={held} mine={mine} />
          {!rent && vehicle.condition && (
            <span className="pill pill-grey">{shortCondition(vehicle.condition)}</span>
          )}
          {rent && vehicle.weeklyRate > 0 && (
            <span className="pill pill-grey">{money(vehicle.weeklyRate)} a week</span>
          )}
          {!rent && monthly != null && (
            <span className="pill pill-grey">{money(monthly)}/mo finance</span>
          )}
          {!rent && can.reserve && !out && (
            <span className="pill pill-grey">{money(depositDue(dealership, vehicle.price))} holds it</span>
          )}
        </div>

        <div className="v-foot">
          <button className="btn btn-ghost btn-sm grow" onClick={() => onOpen(vehicle)}>Details</button>
          <button
            className="btn btn-primary btn-sm grow"
            onClick={() => onAct(vehicle, rent ? 'rent' : 'enquiry')}
            disabled={out || isOwner}
            title={isOwner ? 'This is your own listing' : undefined}
          >
            {isOwner ? 'Your listing' : out ? outLabel : actionLabel}
          </button>
        </div>
        {!isOwner && !out && <WhatsAppLink dealership={dealership} vehicle={vehicle} mode={mode} />}
      </div>
    </article>
  );
}
