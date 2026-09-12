import { IHeart, IGauge, IGear, IUsers, IFuel } from '../components/Icons';
import Availability, { isOut } from '../components/Availability';
import { money, miles } from '../lib/format';

export default function VehicleCard({ vehicle, mode, isFav, onFav, onOpen, onAct }) {
  const out = isOut(vehicle);
  const rent = mode === 'rent';
  const shot = vehicle.images?.[0];

  return (
    <article className={`v-card${out ? ' out' : ''}`}>
      <div className="v-shot">
        {shot
          ? <img src={shot} alt={vehicle.name} loading="lazy" />
          : <div className="empty" style={{ height: '100%', justifyContent: 'center' }}><span className="empty-icon">🚗</span></div>}

        <div className="v-shot-tags">
          {vehicle.featured && !out && <span className="tag tag-featured">Featured</span>}
          <span className="tag">{vehicle.bodyType}</span>
        </div>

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
            {rent && <small>per day</small>}
          </div>
        </div>

        <div className="v-specs">
          <span className="v-spec"><IGauge />{miles(vehicle.mileage)}</span>
          <span className="v-spec"><IGear />{vehicle.transmission}</span>
          <span className="v-spec"><IFuel />{vehicle.fuelType}</span>
          <span className="v-spec"><IUsers />{vehicle.seats}</span>
        </div>

        <Availability vehicle={vehicle} mode={mode} />

        <div className="v-foot">
          <button className="btn btn-ghost btn-sm grow" onClick={() => onOpen(vehicle)}>Details</button>
          <button
            className="btn btn-primary btn-sm grow"
            onClick={() => onAct(vehicle)}
            disabled={out}
          >
            {out ? (rent ? 'Booked' : 'Sold') : rent ? 'Reserve' : 'Buy now'}
          </button>
        </div>
      </div>
    </article>
  );
}
