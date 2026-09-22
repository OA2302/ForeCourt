import {
  planPrice, planMoney, planCurrency, yearlyMonths, yearlySaving, applyPricing,
  DEFAULT_PRICES, DEFAULT_YEARLY_MONTHS,
} from './planPricing';

beforeEach(() => {
  applyPricing({ prices: DEFAULT_PRICES, currency: 'USD', yearlyMonths: DEFAULT_YEARLY_MONTHS });
});

describe('planPrice', () => {
  it('reads a plan by the month', () => {
    expect(planPrice('starter')).toBe(49);
    expect(planPrice('scale')).toBe(399);
  });

  it('charges 11 months for a year, not 12', () => {
    expect(planPrice('starter', 'year')).toBe(49 * 11);
    expect(yearlySaving('starter')).toBe(49);
  });

  it('keeps Free free, whichever term', () => {
    expect(planPrice('free')).toBe(0);
    expect(planPrice('free', 'year')).toBe(0);
    expect(yearlySaving('free')).toBe(0);
  });

  it('treats a plan it has never heard of as free rather than throwing', () => {
    expect(planPrice('enterprise')).toBe(0);
  });
});

describe('applyPricing', () => {
  it('takes new prices and a new currency', () => {
    expect(applyPricing({ prices: { starter: 15000 }, currency: 'ngn', yearlyMonths: 10 })).toBe(true);
    expect(planPrice('starter')).toBe(15000);
    expect(planCurrency()).toBe('NGN');
    expect(yearlyMonths()).toBe(10);
    expect(planPrice('starter', 'year')).toBe(150000);
  });

  it('says nothing changed when nothing did, so no re-render happens', () => {
    expect(applyPricing({ prices: DEFAULT_PRICES, currency: 'USD', yearlyMonths: DEFAULT_YEARLY_MONTHS })).toBe(false);
  });

  it('fills in a plan the server did not mention', () => {
    applyPricing({ prices: { starter: 20 }, currency: 'NGN', yearlyMonths: 11 });
    expect(planPrice('starter')).toBe(20);
    expect(planPrice('growth')).toBe(DEFAULT_PRICES.growth);
  });

  it('falls back rather than breaking on nonsense from the server', () => {
    applyPricing({ prices: null, currency: null, yearlyMonths: 0 });
    expect(planCurrency()).toBe('USD');
    expect(yearlyMonths()).toBe(DEFAULT_YEARLY_MONTHS);
  });
});

describe('planMoney', () => {
  it('writes the price in whatever the platform bills in', () => {
    applyPricing({ prices: { starter: 15000 }, currency: 'NGN', yearlyMonths: 11 });
    // Naira is quoted whole; nobody writes kobo on an invoice at this size.
    expect(planMoney('starter')).toMatch(/15,000/);
    expect(planMoney('starter')).not.toMatch(/\.00/);
  });

  // The whole point of a small price: a test payment that really is small.
  it('can be set low enough to test a real payment', () => {
    applyPricing({ prices: { starter: 20 }, currency: 'NGN', yearlyMonths: 11 });
    expect(planPrice('starter')).toBe(20);
  });
});
