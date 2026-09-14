/**
 * Currency is a per-dealership setting: a Lagos forecourt prices in naira, a
 * Leeds one in pounds, and the same component renders both. Everything that
 * shows a price takes the dealership's code, so nothing is hard-coded to $.
 */

export const CURRENCIES = [
  { code: 'NGN', label: 'Nigerian naira', symbol: '₦' },
  { code: 'USD', label: 'US dollar', symbol: '$' },
  { code: 'GBP', label: 'Pound sterling', symbol: '£' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GHS', label: 'Ghanaian cedi', symbol: 'GH₵' },
  { code: 'KES', label: 'Kenyan shilling', symbol: 'KSh' },
  { code: 'ZAR', label: 'South African rand', symbol: 'R' },
  { code: 'CAD', label: 'Canadian dollar', symbol: 'CA$' },
  { code: 'AUD', label: 'Australian dollar', symbol: 'A$' },
];

const SYMBOL = Object.fromEntries(CURRENCIES.map((c) => [c.code, c.symbol]));

export const symbolFor = (currency) => SYMBOL[currency] || '$';

/**
 * Naira and the shilling-style currencies are quoted whole — nobody writes
 * ₦4,250,000.00 on a windscreen — so minor units are opt-in per call.
 */
export function money(n, { currency = 'USD', cents = false } = {}) {
  const value = Number(n || 0);
  const digits = cents ? 2 : 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    // Older engines reject narrowSymbol, and unknown codes throw outright.
    return `${symbolFor(currency)}${value.toLocaleString('en-US', {
      minimumFractionDigits: digits, maximumFractionDigits: digits,
    })}`;
  }
}

/** For stat tiles and cards, where the exact figure is not the point. */
export function compactMoney(n, currency = 'USD') {
  const v = Number(n || 0);
  const s = symbolFor(currency);
  if (v >= 1_000_000_000) return `${s}${(v / 1_000_000_000).toFixed(v % 1_000_000_000 === 0 ? 0 : 1)}B`;
  if (v >= 1_000_000) return `${s}${(v / 1_000_000).toFixed(v % 1_000_000 === 0 ? 0 : 1)}M`;
  if (v >= 1_000) return `${s}${(v / 1_000).toFixed(v % 1_000 === 0 ? 0 : 1)}k`;
  return money(v, { currency });
}

/** Curried formatter, for screens that render dozens of prices in one currency. */
export const moneyIn = (currency = 'USD') => (n, opts) => money(n, { currency, ...opts });
