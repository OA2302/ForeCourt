import { useState, useEffect, useCallback } from 'react';
import { IClose, ICheck, IHeart } from '../components/Icons';
import Availability, { isOut } from '../components/Availability';
import { money, miles } from '../lib/format';

export default function VehicleDetail({ vehicle, mode, isFav, onFav, onAct, onClose }) {
  const [i, setI] = useState(0);
  const images = vehicle.images || [];
  const out = isOut(vehicle);
  const rent = mode === 'rent';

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
  ];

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

        <div className="detail-body">
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <Availability vehicle={vehicle} mode={mode} />
            {vehicle.featured && <span className="pill pill-accent">Featured</span>}
            <span className="pill pill-grey">{vehicle.bodyType}</span>
          </div>

          <h2 className="detail-name">{vehicle.name}</h2>
          <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{vehicle.year} · {vehicle.brand}</div>

          <div className="detail-price mono">
            {rent ? money(vehicle.dailyRate) : money(vehicle.price)}
            {rent && <small> / day</small>}
          </div>

          {vehicle.description && <p className="detail-desc">{vehicle.description}</p>}

          <div className="spec-grid">
            {specs.map(([k, v]) => (
              <div className="spec-cell" key={k}>
                <div className="spec-k">{k}</div>
                <div className="spec-v">{v}</div>
              </div>
            ))}
          </div>

          {vehicle.features?.length > 0 && (
            <>
              <div className="block-h">What's included</div>
              <div className="feat-list">
                {vehicle.features.map((f) => <span className="feat" key={f}><ICheck />{f}</span>)}
              </div>
            </>
          )}
        </div>

        <div className="detail-foot">
          <button className={`btn btn-ghost${isFav ? ' on' : ''}`} onClick={() => onFav(vehicle.id)} style={{ color: isFav ? 'var(--red)' : undefined }}>
            <IHeart filled={isFav} />{isFav ? 'Saved' : 'Save'}
          </button>
          <button className="btn btn-primary grow" onClick={() => onAct(vehicle)} disabled={out}>
            {out ? (rent ? 'Fully booked' : 'Sold out') : rent ? 'Check dates' : 'Buy now'}
          </button>
        </div>
      </aside>
    </>
  );
}
