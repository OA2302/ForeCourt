import { planFor } from './plans';
import { planPrice } from './planPricing';

/**
 * Where a dealership stands with its subscription.
 *
 * A plan runs 31 days. With a card on it, it renews itself on that day. If
 * the charge fails, or there is no card, there are two days' grace, and after
 * that the storefront is paused: no listings, no enquiries, no bookings. A
 * failed card keeps being tried once a day for 14 days from the renewal
 * date. Nothing is deleted, ever, by anything here; only platform staff
 * remove a dealership, by hand, and everything is exactly where they left it
 * when they pay.
 *
 * This mirrors plan_lapsed() in schema.sql, which is what actually enforces
 * it — RLS hides the vehicles whatever the browser believes. The two must
 * agree, so if the grace period changes here it changes there in the same
 * breath. What this adds is the shape of the warning beforehand, which the
 * database has no opinion about.
 */
export const CYCLE_DAYS = 31;
export const GRACE_DAYS = 2;
export const RETRY_DAYS = 14; // how long a failed card keeps being tried, once a day
export const WARN_DAYS = 7;   // how early the "renews soon" notice appears

const DAY = 86_400_000;

/** Whole days from `now` to `then`, rounded up so a few hours left still reads as "1 day". */
const daysTo = (then, now) => Math.ceil((then - now) / DAY);

/**
 * `{ state, days, renewsAt, endsAt }`.
 *
 * state is one of:
 *   'none'   — free plan, or a paid one with no renewal date (seeded, or
 *              granted by staff). Never expires; show nothing.
 *   'active' — paid up, more than a week to go.
 *   'due'    — renews within WARN_DAYS. `days` counts down to it.
 *   'grace'  — the date has passed but the storefront is still up. `days`
 *              counts down to when it goes dark.
 *   'lapsed' — storefront is hidden until they renew.
 *   'cancelled' — they stopped it themselves; hidden the same way, and they
 *              can switch back on for nothing until the paid time runs out.
 */
export function planState(dealership, now = Date.now()) {
  const plan = planFor(dealership);
  const price = planPrice(plan.id);
  const renewsAt = dealership?.planRenewsAt ? new Date(dealership.planRenewsAt).getTime() : null;

  // 'cancelled' is dark for the same reason 'lapsed' is, and plan_lapsed() in
  // schema.sql already said so — leaving it out here meant the database hid
  // the listings while the browser carried on drawing the storefront.
  if (dealership?.planStatus === 'lapsed' || dealership?.planStatus === 'cancelled') {
    return { state: dealership.planStatus, days: 0, renewsAt, endsAt: renewsAt };
  }
  if (price === 0 || !renewsAt || Number.isNaN(renewsAt)) {
    return { state: 'none', days: null, renewsAt: null, endsAt: null };
  }

  const endsAt = renewsAt + GRACE_DAYS * DAY;
  if (now > endsAt) return { state: 'lapsed', days: 0, renewsAt, endsAt };
  if (now > renewsAt) return { state: 'grace', days: daysTo(endsAt, now), renewsAt, endsAt };

  const days = daysTo(renewsAt, now);
  return { state: days <= WARN_DAYS ? 'due' : 'active', days, renewsAt, endsAt };
}

/** True when the storefront should be dark — the one check the app reads. */
export const isLapsed = (dealership, now = Date.now()) =>
  ['lapsed', 'cancelled'].includes(planState(dealership, now).state);

/** True when there is something worth putting in front of the dealer. */
export const needsAttention = (state) => ['due', 'grace', 'lapsed', 'cancelled'].includes(state);
