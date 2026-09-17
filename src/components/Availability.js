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

import { stockFor } from '../lib/offer';

export function unitsLeft(vehicle, held = 0, mode = 'sale') {
  return Math.max(0, stockFor(vehicle, mode) - Number(held || 0));
}

export function availability(vehicle, mode = 'sale', held = 0, mine = false) {
  const stock = stockFor(vehicle, mode);
  const left = unitsLeft(vehicle, held, mode);

  if (stock <= 0) {
    return mode === 'rent'
      ? { key: 'out', tone: 'grey', label: 'Not in the fleet' }
      : { key: 'out', tone: 'red', label: 'Sold out' };
  }

  /**
   * A hire that is out today is not a hire that is unavailable — somebody
   * having it this week says nothing about next month, and the calendar in
   * the checkout is what actually decides, day by day. Only an empty fleet
   * takes a rental off the market; anything else here is information, not a
   * closed door. (It used to say "Booked" and disable the button, which told
   * people to go away over a single day's booking.)
   */
  if (mode === 'rent') {
    if (mine) return { key: 'mine', tone: 'accent', label: 'You have this booked' };
    if (left <= 0) return { key: 'busy', tone: 'grey', label: 'Out today — book ahead' };
    if (vehicle?.highDemand) return { key: 'hot', tone: 'amber', label: 'Books up fast', live: true };
    return { key: 'ok', tone: 'green', label: 'Available' };
  }

  if (left <= 0) return { key: 'held', tone: 'amber', label: 'Reserved' };
  if (vehicle?.highDemand) return { key: 'hot', tone: 'amber', label: 'Selling fast', live: true };
  return { key: 'ok', tone: 'green', label: 'Available' };
}

/** True when nobody can take this one right now, for whichever reason. */
export const isOut = (vehicle, held = 0, mode = 'sale') => {
  if (!(stockFor(vehicle, mode) > 0)) return true;
  if (mode === 'rent') return false;   // dates decide a hire, not today's count
  return unitsLeft(vehicle, held, mode) <= 0;
};

export default function Availability({ vehicle, mode = 'sale', held = 0, mine = false, className = '' }) {
  const a = availability(vehicle, mode, held, mine);
  return (
    <span className={`pill pill-${a.tone}${a.live ? ' pill-live' : ''}${className ? ` ${className}` : ''}`}>
      <span className="pill-dot" />{a.label}
    </span>
  );
}
