import { planFor } from './plans';

/**
 * Where a dealership stands with its subscription.
 *
 * A plan runs 31 days. When the renewal date passes there is one day's grace —
 * enough for a card that failed on a Sunday — and after that the storefront
 * stops being public: no listings, no enquiries, no bookings. Nothing is
 * deleted, ever, by anything here; only platform staff remove a dealership,
 * by hand, and everything is exactly where they left it when they pay.
 *
 * This mirrors plan_lapsed() in schema.sql, which is what actually enforces
 * it — RLS hides the vehicles whatever the browser believes. The two must
 * agree, so if the grace period changes here it changes there in the same
 * breath. What this adds is the shape of the warning beforehand, which the
 * database has no opinion about.
 */
export const CYCLE_DAYS = 31;
export const GRACE_DAYS = 1;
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
 */
export function planState(dealership, now = Date.now()) {
  const plan = planFor(dealership);
  const renewsAt = dealership?.planRenewsAt ? new Date(dealership.planRenewsAt).getTime() : null;

  if (dealership?.planStatus === 'lapsed') {
    return { state: 'lapsed', days: 0, renewsAt, endsAt: renewsAt };
  }
  if (plan.price === 0 || !renewsAt || Number.isNaN(renewsAt)) {
    return { state: 'none', days: null, renewsAt: null, endsAt: null };
  }

  const endsAt = renewsAt + GRACE_DAYS * DAY;
  if (now > endsAt) return { state: 'lapsed', days: 0, renewsAt, endsAt };
  if (now > renewsAt) return { state: 'grace', days: daysTo(endsAt, now), renewsAt, endsAt };

  const days = daysTo(renewsAt, now);
  return { state: days <= WARN_DAYS ? 'due' : 'active', days, renewsAt, endsAt };
}

/** True when the storefront should be dark — the one check the app reads. */
export const isLapsed = (dealership, now = Date.now()) => planState(dealership, now).state === 'lapsed';

/** True when there is something worth putting in front of the dealer. */
export const needsAttention = (state) => state === 'due' || state === 'grace' || state === 'lapsed';
