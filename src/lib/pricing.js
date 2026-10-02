/**
 * The two sums a dealership actually argues with customers about: what a hire
 * costs once the rate card is applied, and what a car costs per month on
 * finance. Both live here so the storefront, the checkout and the dashboard
 * quote identical figures.
 */

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/** House rules from the dealership, overridden per vehicle where it says so. */
export function rentalTerms(vehicle = {}, dealership = {}) {
  return {
    minDays: num(vehicle.minDays) || num(dealership.rentalMinDays) || 1,
    maxDays: num(vehicle.maxDays) ?? num(dealership.rentalMaxDays) ?? null,
    minAge: num(vehicle.minAge) || num(dealership.rentalMinAge) || 21,
    mileage: num(vehicle.mileageAllowance) ?? num(dealership.rentalMileage) ?? null,
    deposit: num(vehicle.securityDeposit) ?? num(dealership.rentalDeposit) ?? 0,
    insurance: vehicle.insuranceIncluded ?? dealership.rentalInsurance ?? true,
  };
}

/**
 * Prices a hire off the rate card the way a rental desk does: fill the longest
 * tiers first, then check whether rounding the remainder up to the next tier is
 * cheaper for the customer — seven days at the weekly rate routinely beats six
 * at the daily one, and quoting the higher number loses the booking.
 */
export function rentalQuote(vehicle = {}, days = 1, dealership = {}) {
  const daily = num(vehicle.dailyRate) || 0;
  const weekly = num(vehicle.weeklyRate);
  const monthly = num(vehicle.monthlyRate);
  const n = Math.max(1, Math.round(days || 1));

  const tiers = [
    monthly ? { key: 'month', label: 'Monthly rate', size: 30, rate: monthly } : null,
    weekly ? { key: 'week', label: 'Weekly rate', size: 7, rate: weekly } : null,
  ].filter(Boolean);

  const lines = [];
  let left = n;

  for (const tier of tiers) {
    const count = Math.floor(left / tier.size);
    if (count > 0) {
      lines.push({ ...tier, qty: count, total: count * tier.rate });
      left -= count * tier.size;
    }
  }

  if (left > 0) {
    // Would the next tier up actually be cheaper for what is left?
    const upgrade = tiers
      .filter((t) => t.size > left)
      .sort((a, b) => a.size - b.size)
      .find((t) => t.rate < left * daily);

    if (upgrade) {
      const existing = lines.find((l) => l.key === upgrade.key);
      if (existing) { existing.qty += 1; existing.total += upgrade.rate; }
      else lines.push({ ...upgrade, qty: 1, total: upgrade.rate });
      left = 0;
    } else {
      lines.push({ key: 'day', label: 'Daily rate', size: 1, rate: daily, qty: left, total: left * daily });
      left = 0;
    }
  }

  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const atDaily = n * daily;
  const terms = rentalTerms(vehicle, dealership);

  return {
    days: n,
    lines,
    subtotal,
    deposit: terms.deposit,
    dueNow: subtotal + terms.deposit,
    saved: Math.max(0, atDaily - subtotal),
    perDay: subtotal / n,
    terms,
  };
}

/** The rate card as a storefront shows it: each tier with its effective per-day. */
export function rateCard(vehicle = {}) {
  const rows = [
    { key: 'day', label: 'Per day', days: 1, rate: num(vehicle.dailyRate) },
    { key: 'week', label: 'Per week', days: 7, rate: num(vehicle.weeklyRate) },
    { key: 'month', label: 'Per month', days: 30, rate: num(vehicle.monthlyRate) },
  ].filter((r) => r.rate > 0);

  const daily = num(vehicle.dailyRate) || 0;
  return rows.map((r) => ({
    ...r,
    perDay: r.rate / r.days,
    saving: daily && r.days > 1 ? Math.max(0, 1 - r.rate / (daily * r.days)) : 0,
  }));
}

/**
 * Standard amortising monthly payment — the same formula a dealer's finance
 * calculator uses, so the number on the storefront matches the paperwork.
 */
export function financeQuote({ price = 0, deposit = 0, apr = 9.9, months = 48 }) {
  const financed = Math.max(0, Number(price) - Number(deposit));
  const n = Math.max(1, Number(months));
  const r = Number(apr) / 100 / 12;

  const monthly = r === 0 ? financed / n : (financed * r) / (1 - (1 + r) ** -n);
  const totalPayable = monthly * n + Number(deposit);

  return {
    financed,
    months: n,
    apr: Number(apr),
    deposit: Number(deposit),
    monthly: Math.round(monthly * 100) / 100,
    totalPayable: Math.round(totalPayable * 100) / 100,
    interest: Math.round((monthly * n - financed) * 100) / 100,
  };
}

/** What a dealership asks for up front when it takes reservations. */
export function depositDue(dealership = {}, amount = 0) {
  const flat = num(dealership.depositFlat);
  if (flat > 0) return Math.min(flat, amount);
  const pct = num(dealership.depositPct) || 10;
  return Math.round((amount * pct) / 100);
}

/** How firm a car's price is, in the words Nigerian listings use, or null for nothing said. */
export const PRICE_TERMS_LABEL = { negotiable: 'Negotiable', slightly: 'Slightly negotiable', fixed: 'Fixed price' };
export const priceTermsLabel = (vehicle) => PRICE_TERMS_LABEL[vehicle?.priceTerms] || null;

/** Which checkout buttons a storefront offers. Enquiry is always one of them. */
export function payOptions(dealership = {}) {
  return {
    enquiry: true,
    deposit: Boolean(dealership.acceptDeposit),
    full: Boolean(dealership.acceptFull),
  };
}

/**
 * What a buyer can actually do with a car for sale.
 *
 * This is the shape of a real forecourt, not a shop checkout: almost nobody
 * card-pays the price of a car online. They book a test drive, put a refundable
 * deposit down to hold it, or apply for finance — and settle the balance with
 * the dealer. Paying outright online exists, but only where a dealer has
 * deliberately turned it on.
 */
export function saleActions(dealership = {}, vehicle = {}) {
  return {
    enquiry: true,
    testDrive: dealership.testDrives !== false,
    reserve: Boolean(dealership.acceptDeposit),
    finance: Boolean(dealership.financeEnabled && vehicle.financeAvailable && Number(vehicle.price) > 0),
    partExchange: dealership.partExchange !== false,
    full: Boolean(dealership.acceptFull),
  };
}
