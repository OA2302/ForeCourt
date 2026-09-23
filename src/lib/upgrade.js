/**
 * Moving up to a bigger plan while the current one still has time on it.
 *
 * The unused share of the period already paid for comes off the new plan:
 * ten days left of a 31-day month at 49 is 15 off, and a year works the same
 * way over 365 days. It was a flat half off with 15 or more days left, which
 * gave nothing at 14 days and too little at 30.
 *
 * The new plan's period starts the day it is paid for. It used to
 * be added on top of whatever was left, which meant an upgrade quietly turned
 * the leftover Starter days into Growth days for free. The credit replaces
 * that, so the two must never both apply.
 *
 * Only money that was really paid counts. A dealership with free days on
 * its plan (from before plans were paid for up front) has paid nothing, so
 * gets nothing off, and keeps its remaining free days on the new plan.
 *
 * upgrade_credit_for() and apply_payment() in schema.sql are the copies that
 * decide what is charged. This one is for the demo backend and for showing
 * the number before anyone clicks, and has to agree with them.
 */

const DAY = 86_400_000;
const RANK = { free: 0, starter: 1, growth: 2, scale: 3 };
const rank = (id) => RANK[id] ?? 0;
// Whole units of the currency, rounded down. Prices are shown whole (nobody
// quotes ₦7,500.50), so the figure on the button is exactly the one charged.
const whole = (n) => Math.floor(n);

export const isUpgrade = (fromPlan, toPlan) => rank(toPlan) > rank(fromPlan);

/** Whole days left on the current period, or 0 once it has run out. */
export function daysLeft(dealership, now = Date.now()) {
  const ends = Date.parse(dealership?.planRenewsAt || '');
  return ends > now ? Math.floor((ends - now) / DAY) : 0;
}

/**
 * What the period now running was worth: the money taken, plus any credit
 * that money was topped up with, unless that credit turned out to be spent.
 */
const periodValue = (payment) => Number(payment.amount)
  + (payment.detail?.credit_void ? 0 : Number(payment.detail?.credit) || 0);

/**
 * How much comes off `toPlan` right now. `lastPayment` is the payment the
 * dealership's planReference points at; anything else earns nothing.
 */
export function upgradeCredit({ dealership, lastPayment, toPlan, currency, now = Date.now() }) {
  if (!dealership || !isUpgrade(dealership.plan, toPlan)) return 0;
  if ((dealership.planStatus || 'active') !== 'active') return 0;
  if (!dealership.planRenewsAt || !dealership.planReference) return 0;

  const p = lastPayment;
  if (!p || p.kind !== 'plan' || p.status !== 'paid' || p.reference !== dealership.planReference) return 0;
  if ((p.detail?.plan || '') !== dealership.plan) return 0;
  if (String(p.currency || '').toUpperCase() !== String(currency || '').toUpperCase()) return 0;

  const left = (Date.parse(dealership.planRenewsAt) - now) / DAY;
  if (!(left > 0)) return 0;

  // Only the latest payment counts. It covers the last stretch of whatever
  // time is left, so its unused share is exact; an earlier early renewal is
  // left out rather than guessed at.
  const paid = periodValue(p);
  const period = p.detail?.term === 'year' ? 365 : 31;
  return whole(Math.min(paid, (paid * left) / period));
}

/**
 * The part of a credit that can be used on a plan at `price`. A yearly plan
 * with most of the year left can be worth more than a month of the next one
 * up, and a payment still has to be for something, so at least one unit of
 * the currency is always paid. start_payment() caps it the same way.
 */
export const usableCredit = (credit, price) => Math.min(Number(credit) || 0, Math.max(Number(price) - 1, 0));

/**
 * What a settled plan payment buys. Returns `{ from, days, voided }`, or null
 * when it buys nothing at all.
 *
 * A credit is checked again here, because between opening a checkout and
 * paying it things can move. Two upgrade checkouts paid one after the other
 * would otherwise each take the same credit. When that happens the second is
 * still honoured, just for the days its money actually covers.
 */
export function planPeriod({ dealership, payment, price, now = Date.now() }) {
  const term = payment.detail?.term === 'year' ? 365 : 31;
  let credit = Number(payment.detail?.credit) || 0;
  let voided = false;

  if (credit > 0 && (dealership.plan !== payment.detail?.credit_from
                     || (dealership.planReference || null) !== (payment.detail?.credit_ref || null))) {
    credit = 0;
    voided = true;
  }

  let days = term;
  if (Number(payment.amount) + credit < price) {
    // A short payment that never carried a credit is a tampered or stale
    // row. It records the money and buys nothing, as it always has.
    if (!voided) return null;
    days = Math.floor((term * Number(payment.amount)) / price);
    if (days < 1) return null;
  }

  // An upgrade on time that was paid for starts today: the credit is what
  // the leftover days were worth. Everything else adds on to what is left.
  const renews = Date.parse(dealership.planRenewsAt || '') || 0;
  const startsNow = isUpgrade(dealership.plan, payment.detail?.plan) && Boolean(dealership.planReference);
  return { from: startsNow ? now : Math.max(now, renews), days, voided };
}
