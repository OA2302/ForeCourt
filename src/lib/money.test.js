import { CURRENCIES, symbolFor, money, compactMoney, moneyIn } from './money';

describe('symbolFor', () => {
  it('returns the right symbol for every seeded currency', () => {
    expect(symbolFor('NGN')).toBe('₦');
    expect(symbolFor('USD')).toBe('$');
    expect(symbolFor('GBP')).toBe('£');
  });

  it('falls back to $ for a currency Forecourt does not list', () => {
    expect(symbolFor('XYZ')).toBe('$');
  });

  it('CURRENCIES and the symbol lookup stay in sync', () => {
    CURRENCIES.forEach((c) => expect(symbolFor(c.code)).toBe(c.symbol));
  });
});

describe('money', () => {
  it('formats USD with cents by default off, two decimals when asked', () => {
    expect(money(24500, { currency: 'USD' })).toBe('$24,500');
    expect(money(24500.5, { currency: 'USD', cents: true })).toBe('$24,500.50');
  });

  it('formats GBP with its symbol', () => {
    expect(money(999, { currency: 'GBP' })).toBe('£999');
  });

  it('formats naira as a whole number — nobody prices a car to the kobo', () => {
    expect(money(4250000, { currency: 'NGN' })).toBe('₦4,250,000');
  });

  it('treats missing or non-numeric input as zero rather than throwing', () => {
    expect(money(undefined, { currency: 'USD' })).toBe('$0');
    expect(money(null, { currency: 'USD' })).toBe('$0');
  });

  it('defaults to USD when no currency is given', () => {
    expect(money(100)).toBe('$100');
  });
});

describe('compactMoney', () => {
  it('leaves small amounts as ordinary money', () => {
    expect(compactMoney(500, 'USD')).toBe('$500');
  });

  it('abbreviates thousands, dropping the decimal when it is exact', () => {
    expect(compactMoney(12000, 'USD')).toBe('$12k');
    expect(compactMoney(12500, 'USD')).toBe('$12.5k');
  });

  it('abbreviates millions', () => {
    expect(compactMoney(2000000, 'USD')).toBe('$2M');
    expect(compactMoney(2500000, 'USD')).toBe('$2.5M');
  });

  it('abbreviates billions', () => {
    expect(compactMoney(1000000000, 'NGN')).toBe('₦1B');
  });
});

describe('moneyIn', () => {
  it('curries a currency so callers stop repeating it', () => {
    const gbp = moneyIn('GBP');
    expect(gbp(1500)).toBe('£1,500');
    expect(gbp(1500.4, { cents: true })).toBe('£1,500.40');
  });

  it('defaults to USD when called with no currency', () => {
    const fmt = moneyIn();
    expect(fmt(10)).toBe('$10');
  });
});
