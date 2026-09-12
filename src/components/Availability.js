/**
 * Buyer-facing availability.
 *
 * Shoppers never see the raw stock number — only a status. The count stays in
 * the dealer dashboard, where it is the operator's business. `highDemand` is a
 * per-vehicle flag the dealer sets when something is nearly gone and they want
 * shoppers to feel the urgency.
 */

export function availability(vehicle, mode = 'sale') {
  const stock = Number(vehicle?.stock ?? 0);
  if (!(stock > 0)) {
    return mode === 'rent'
      ? { key: 'out', tone: 'grey', label: 'Fully booked' }
      : { key: 'out', tone: 'red', label: 'Sold out' };
  }
  if (vehicle?.highDemand) {
    return mode === 'rent'
      ? { key: 'hot', tone: 'amber', label: 'Books up fast', live: true }
      : { key: 'hot', tone: 'amber', label: 'Selling fast', live: true };
  }
  return mode === 'rent'
    ? { key: 'ok', tone: 'green', label: 'Available' }
    : { key: 'ok', tone: 'green', label: 'Available' };
}

export const isOut = (vehicle) => !(Number(vehicle?.stock ?? 0) > 0);

export default function Availability({ vehicle, mode = 'sale', className = '' }) {
  const a = availability(vehicle, mode);
  return (
    <span className={`pill pill-${a.tone}${a.live ? ' pill-live' : ''}${className ? ` ${className}` : ''}`}>
      <span className="pill-dot" />{a.label}
    </span>
  );
}
