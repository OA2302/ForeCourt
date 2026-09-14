/**
 * Buyer-facing availability.
 *
 * Shoppers never see the raw stock number — only a status. The count stays in
 * the dealer dashboard, where it is the operator's business. `highDemand` is a
 * per-vehicle flag the dealer sets when something is nearly gone and they want
 * shoppers to feel the urgency.
 *
 * `held` is how many units are spoken for: orders the dealer has confirmed or
 * that have been paid, and for hire, bookings that overlap the dates being
 * asked about. It is derived (see dealership_availability in schema.sql), so a
 * cancelled order frees the car again on its own.
 *
 * The distinction that matters to a shopper: **Reserved** means someone got
 * there first but the deal can still fall through — worth an enquiry. **Sold
 * out** means the dealer has none. Collapsing the two, as this used to, tells
 * people to go away when they should be leaving their number.
 */

export function unitsLeft(vehicle, held = 0) {
  return Math.max(0, Number(vehicle?.stock ?? 0) - Number(held || 0));
}

export function availability(vehicle, mode = 'sale', held = 0) {
  const stock = Number(vehicle?.stock ?? 0);
  const left = unitsLeft(vehicle, held);

  if (stock <= 0) {
    return mode === 'rent'
      ? { key: 'out', tone: 'grey', label: 'Not in the fleet' }
      : { key: 'out', tone: 'red', label: 'Sold out' };
  }

  if (left <= 0) {
    return mode === 'rent'
      ? { key: 'held', tone: 'grey', label: 'Booked for these dates' }
      : { key: 'held', tone: 'amber', label: 'Reserved' };
  }

  if (vehicle?.highDemand) {
    return mode === 'rent'
      ? { key: 'hot', tone: 'amber', label: 'Books up fast', live: true }
      : { key: 'hot', tone: 'amber', label: 'Selling fast', live: true };
  }

  return { key: 'ok', tone: 'green', label: 'Available' };
}

/** True when nobody can take this one right now, for whichever reason. */
export const isOut = (vehicle, held = 0) =>
  !(Number(vehicle?.stock ?? 0) > 0) || unitsLeft(vehicle, held) <= 0;

export default function Availability({ vehicle, mode = 'sale', held = 0, className = '' }) {
  const a = availability(vehicle, mode, held);
  return (
    <span className={`pill pill-${a.tone}${a.live ? ' pill-live' : ''}${className ? ` ${className}` : ''}`}>
      <span className="pill-dot" />{a.label}
    </span>
  );
}
