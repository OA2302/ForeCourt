import { money } from './money';

/**
 * What the platform charges for its own plans.
 *
 * Prices used to be written into src/backend/seed.js and again into
 * plan_price() in schema.sql, so changing one was a code change and
 * forgetting the other was a way to sell Scale for the price of Starter.
 * They live in platform_settings now, and the database is still the thing
 * that decides whether a payment was enough — this is only how the app says
 * the number out loud.
 *
 * Read synchronously from a copy kept in this browser, for the same reason
 * brand() is: prices render on the landing page before any request could come
 * back, and a price that flickered from one figure to another would be worse
 * than one that is a few hours stale. The real values arrive straight after.
 *
 * A year costs `yearlyMonths` months rather than twelve — one on the house by
 * default. What each plan *includes* stays in seed.js; that is a product
 * decision, not a number.
 */
export const DEFAULT_PRICES = { free: 0, starter: 49, growth: 149, scale: 399 };
export const DEFAULT_CURRENCY = 'USD';
export const DEFAULT_YEARLY_MONTHS = 11;

const CACHE_KEY = 'forecourt.pricing';

const cached = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (!raw?.prices) return null;
    return raw;
  } catch { return null; }   // private mode, blocked storage, junk
};

let current = cached() || {
  prices: DEFAULT_PRICES,
  currency: DEFAULT_CURRENCY,
  yearlyMonths: DEFAULT_YEARLY_MONTHS,
};

/** Every plan's price, as the platform currently charges it. */
export const planPrices = () => current.prices;
export const planCurrency = () => current.currency;
export const yearlyMonths = () => current.yearlyMonths;

/** What one plan costs for a month or for a year. Free is free either way. */
export function planPrice(planId, term = 'month') {
  const monthly = Number(current.prices?.[planId]) || 0;
  if (monthly <= 0) return 0;
  return term === 'year' ? monthly * current.yearlyMonths : monthly;
}

/** The price, written out, in whatever the platform bills in. */
export const planMoney = (planId, term = 'month') =>
  money(planPrice(planId, term), { currency: current.currency });

/** What a year saves against paying by the month. */
export const yearlySaving = (planId) =>
  Math.max(0, planPrice(planId) * 12 - planPrice(planId, 'year'));

/**
 * Takes what the server holds. Returns true when it differs from what has
 * already been rendered, which is the caller's cue to re-render.
 */
export function applyPricing({ prices, currency, yearlyMonths: months } = {}) {
  const next = {
    prices: { ...DEFAULT_PRICES, ...(prices || {}) },
    currency: String(currency || DEFAULT_CURRENCY).toUpperCase(),
    yearlyMonths: Number(months) || DEFAULT_YEARLY_MONTHS,
  };
  if (JSON.stringify(next) === JSON.stringify(current)) return false;
  current = next;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(next)); } catch { /* nothing to cache to */ }
  return true;
}
