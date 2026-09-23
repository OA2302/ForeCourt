// From the seed directly rather than the backend facade, so the demo backend
// can use these rules too without importing itself in a circle.
import { PLANS } from '../backend/seed';

/** The plan a dealership is actually on, falling back to Free for a bad or missing value. */
export const planFor = (dealership) => PLANS[dealership?.plan] || PLANS.free;

const RANK = { free: 0, starter: 1, growth: 2, scale: 3 };
export const planRank = (id) => RANK[id] ?? 0;

/**
 * Why a dealership may not move down to `plan` right now, or null if it may.
 * Mirrors move_down_blocked() in schema.sql, which is what enforces it: a
 * smaller plan only once the paid time has stopped, by cancelling or by
 * running out, and only once the stock fits it. Moving down part-way through
 * a paid month would be a refund by another name.
 */
export function moveDownBlocked(dealership, vehicles, plan, now = Date.now()) {
  const current = planFor(dealership);
  if (planRank(plan.id) >= planRank(current.id)) return null;
  const renews = Date.parse(dealership?.planRenewsAt || '');
  if (dealership?.planStatus !== 'cancelled' && renews > now) {
    return `Cancel your ${current.name} plan first, then choose a smaller one.`;
  }
  const cars = vehicles.length;
  if (plan.listings !== Infinity && cars > plan.listings) {
    return `You have ${cars} cars in your inventory and ${plan.name} allows ${plan.listings}. Remove ${cars - plan.listings} first.`;
  }
  return null;
}

/**
 * Order a plan's listing cap would keep, if only some of a dealership's
 * vehicles fit: featured first, then newest — the ones a dealer would
 * reasonably want kept visible, not an arbitrary cut.
 */
const priority = (a, b) => Number(b.featured) - Number(a.featured) || new Date(b.createdAt) - new Date(a.createdAt);

/** Ids of the vehicles that actually show on the storefront under this plan's cap. */
export function visibleIds(vehicles, dealership) {
  const cap = planFor(dealership).listings;
  if (cap === Infinity || vehicles.length <= cap) return new Set(vehicles.map((v) => v.id));
  return new Set([...vehicles].sort(priority).slice(0, cap).map((v) => v.id));
}

/** How many listings are over the plan's cap right now (0 when within it). */
export function overflowCount(vehicles, dealership) {
  const cap = planFor(dealership).listings;
  return cap === Infinity ? 0 : Math.max(0, vehicles.length - cap);
}

/**
 * What moving to `plan` would take away, given the dealership's current
 * settings and inventory — the list a downgrade confirmation reads out
 * before it happens, not after.
 */
export function downgradeConsequences(dealership, vehicles, plan) {
  const list = [];
  const cap = plan.listings;
  if (cap !== Infinity && vehicles.length > cap) {
    list.push(`${vehicles.length - cap} of your ${vehicles.length} listings will stop showing on your storefront (the newest, non-featured ones first) until you remove some or upgrade again.`);
  }
  if (!plan.deposits && (dealership.acceptDeposit || dealership.acceptFull)) {
    list.push('Taking deposits or full payment online will be turned off.');
  }
  if (!plan.rentals && dealership.modes?.rent) {
    list.push('Renting vehicles will be turned off, so your storefront will show sales only.');
  }
  if (!plan.finance && dealership.financeEnabled) {
    list.push('The finance calculator will be turned off.');
  }
  if (!plan.video) {
    const anyVideo = vehicles.some((v) => v.video);
    if (anyVideo) list.push('Vehicle walkaround videos will stop showing (the files stay, they just won’t display).');
  }
  if (!plan.assistant && planFor(dealership).assistant) {
    list.push('The chat assistant on your storefront will be turned off.');
  }
  return list;
}

/** The settings patch a plan change should carry, forcing off whatever the new plan doesn't include. */
export function planChangePatch(dealership, plan) {
  const patch = { plan: plan.id };
  if (!plan.deposits && (dealership.acceptDeposit || dealership.acceptFull)) {
    patch.acceptDeposit = false;
    patch.acceptFull = false;
  }
  // A storefront that only rented goes back to selling rather than showing
  // nothing at all, the same as fit_to_plan() in schema.sql.
  if (!plan.rentals && dealership.modes?.rent) patch.modes = { sale: true, rent: false };
  if (!plan.finance && dealership.financeEnabled) patch.financeEnabled = false;
  return patch;
}
