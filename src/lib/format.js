// Prices are currency-aware and live in their own module; re-exported here so
// the dozens of `import { money } from '../lib/format'` lines still read well.
export { money, compactMoney, moneyIn, symbolFor, CURRENCIES } from './money';

export const date = (d) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

export const dateTime = (d) =>
  d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

export const shortDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

/** Whole days between two YYYY-MM-DD strings, minimum 1. */
export const daysBetween = (from, to) => {
  if (!from || !to) return 0;
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return Math.max(1, Math.round(ms / 86_400_000));
};

export const today = () => new Date().toISOString().slice(0, 10);

export const addDays = (isoDate, n) => {
  const d = new Date(isoDate || today());
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Collapses a list of YYYY-MM-DD strings into consecutive [from, to] runs. */
export const groupDateRanges = (dates) => {
  const days = [...new Set(dates)].filter(Boolean).sort();
  const ranges = [];
  for (const d of days) {
    const last = ranges[ranges.length - 1];
    if (last && addDays(last.to, 1) === d) last.to = d;
    else ranges.push({ from: d, to: d });
  }
  return ranges;
};

export const slugify = (s) =>
  (s || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 40);

export const initials = (name) =>
  (name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

/**
 * Miles where buyers think in miles (pounds and dollars), kilometres
 * everywhere else, Nigeria included. Only the label changes: the number is
 * whatever the dealer typed, in the unit their buyers read.
 */
export const distanceUnit = (dealership) => (['GBP', 'USD'].includes(String(dealership?.currency || '').toUpperCase()) ? 'mi' : 'km');
export const distance = (n, dealership) => (n ? `${Number(n).toLocaleString()} ${distanceUnit(dealership)}` : '—');

/** Readable contrast colour for text sitting on an arbitrary accent. */
export const inkOn = (hex) => {
  const h = (hex || '').replace('#', '');
  if (h.length !== 6) return '#ffffff';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return L > 0.45 ? '#15171c' : '#ffffff';
};

/** rgba() string from a hex + alpha — used to derive accent tints at runtime. */
export const tint = (hex, alpha) => {
  const h = (hex || '#2451d6').replace('#', '');
  if (h.length !== 6) return `rgba(36,81,214,${alpha})`;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${alpha})`;
};
