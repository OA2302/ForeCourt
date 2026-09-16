import {
  rentalTerms, rentalQuote, rateCard, financeQuote, depositDue, payOptions, saleActions,
} from './pricing';

describe('rentalTerms', () => {
  it('falls back from vehicle to dealership to hard default', () => {
    expect(rentalTerms({}, {})).toEqual({
      minDays: 1, maxDays: null, minAge: 21, mileage: null, deposit: 0, insurance: true,
    });
  });

  it('lets a vehicle override the dealership default', () => {
    const terms = rentalTerms(
      { minDays: 3, maxDays: 21, minAge: 25, mileageAllowance: 100, securityDeposit: 250, insuranceIncluded: false },
      { rentalMinDays: 1, rentalMaxDays: 90, rentalMinAge: 21, rentalMileage: 200, rentalDeposit: 0, rentalInsurance: true },
    );
    expect(terms).toEqual({ minDays: 3, maxDays: 21, minAge: 25, mileage: 100, deposit: 250, insurance: false });
  });

  it('uses the dealership house rule when the vehicle sets nothing', () => {
    const terms = rentalTerms({}, { rentalMinDays: 2, rentalMaxDays: 60, rentalMinAge: 23, rentalMileage: 150, rentalDeposit: 100 });
    expect(terms).toEqual({ minDays: 2, maxDays: 60, minAge: 23, mileage: 150, deposit: 100, insurance: true });
  });

  it('has no maximum when neither the vehicle nor the dealership sets one', () => {
    expect(rentalTerms({}, { rentalMinDays: 2 }).maxDays).toBeNull();
  });
});

describe('rentalQuote', () => {
  const vehicle = { dailyRate: 89, weeklyRate: 550, monthlyRate: 1950 };

  it('prices exactly one week at the weekly rate, not 7 daily rates', () => {
    const q = rentalQuote(vehicle, 7);
    expect(q.lines).toEqual([{ key: 'week', label: 'Weekly rate', size: 7, rate: 550, qty: 1, total: 550 }]);
    expect(q.subtotal).toBe(550);
    expect(q.saved).toBe(73); // 7 * 89 = 623, minus 550
    expect(q.perDay).toBeCloseTo(78.571428571, 6);
  });

  it('quotes 6 days at the daily rate — the weekly tier would not help', () => {
    const q = rentalQuote(vehicle, 6);
    expect(q.lines).toEqual([{ key: 'day', label: 'Daily rate', size: 1, rate: 89, qty: 6, total: 534 }]);
    expect(q.subtotal).toBe(534);
    expect(q.saved).toBe(0);
  });

  it('combines a week plus daily days for the remainder', () => {
    const q = rentalQuote(vehicle, 10);
    expect(q.lines).toEqual([
      { key: 'week', label: 'Weekly rate', size: 7, rate: 550, qty: 1, total: 550 },
      { key: 'day', label: 'Daily rate', size: 1, rate: 89, qty: 3, total: 267 },
    ]);
    expect(q.subtotal).toBe(817);
  });

  it('uses the monthly tier once the stay is long enough, daily for the rest', () => {
    const q = rentalQuote(vehicle, 35);
    expect(q.lines).toEqual([
      { key: 'month', label: 'Monthly rate', size: 30, rate: 1950, qty: 1, total: 1950 },
      { key: 'day', label: 'Daily rate', size: 1, rate: 89, qty: 5, total: 445 },
    ]);
    expect(q.subtotal).toBe(2395);
    expect(q.saved).toBe(720); // 35 * 89 = 3115, minus 2395
  });

  it('adds the deposit from rentalTerms on top of the rental subtotal', () => {
    const q = rentalQuote(vehicle, 7, { rentalDeposit: 200 });
    expect(q.deposit).toBe(200);
    expect(q.dueNow).toBe(750); // 550 subtotal + 200 deposit
  });

  it('never quotes fewer than 1 day, and rounds fractional days', () => {
    expect(rentalQuote(vehicle, 0).days).toBe(1);
    expect(rentalQuote(vehicle, 2.6).days).toBe(3);
  });

  it('falls back to daily-only pricing when no weekly or monthly rate is set', () => {
    const q = rentalQuote({ dailyRate: 40 }, 10);
    expect(q.lines).toEqual([{ key: 'day', label: 'Daily rate', size: 1, rate: 40, qty: 10, total: 400 }]);
  });
});

describe('rateCard', () => {
  it('lists only the tiers a vehicle actually has, with per-day cost and saving', () => {
    const rows = rateCard({ dailyRate: 89, weeklyRate: 550, monthlyRate: 1950 });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ key: 'day', label: 'Per day', days: 1, rate: 89, perDay: 89, saving: 0 });
    expect(rows[1].perDay).toBeCloseTo(78.5714285714, 6);
    expect(rows[1].saving).toBeCloseTo(0.1171749599, 6);
    expect(rows[2]).toMatchObject({ key: 'month', label: 'Per month', days: 30, rate: 1950, perDay: 65 });
    expect(rows[2].saving).toBeCloseTo(0.2696629213, 6);
  });

  it('drops a tier the vehicle does not price', () => {
    const rows = rateCard({ dailyRate: 40 });
    expect(rows).toEqual([{ key: 'day', label: 'Per day', days: 1, rate: 40, perDay: 40, saving: 0 }]);
  });
});

describe('financeQuote', () => {
  it('splits an interest-free loan evenly with zero interest', () => {
    const q = financeQuote({ price: 12000, deposit: 0, apr: 0, months: 12 });
    expect(q).toEqual({
      financed: 12000, months: 12, apr: 0, deposit: 0, monthly: 1000, totalPayable: 12000, interest: 0,
    });
  });

  it('amortises a realistic APR loan', () => {
    const q = financeQuote({ price: 24500, deposit: 2450, apr: 9.9, months: 48 });
    expect(q.financed).toBe(22050);
    expect(q.monthly).toBeCloseTo(558.19, 2);
    expect(q.totalPayable).toBeCloseTo(29242.96, 2);
    expect(q.interest).toBeCloseTo(4742.96, 2);
  });

  it('amortises a larger loan over a longer term', () => {
    const q = financeQuote({ price: 68900, deposit: 10335, apr: 9.9, months: 60 });
    expect(q.financed).toBe(58565);
    expect(q.monthly).toBeCloseTo(1241.45, 2);
    expect(q.totalPayable).toBeCloseTo(84822.21, 2);
    expect(q.interest).toBeCloseTo(15922.21, 2);
  });

  it('never finances a negative amount when the deposit exceeds the price', () => {
    const q = financeQuote({ price: 5000, deposit: 8000, apr: 9.9, months: 24 });
    expect(q.financed).toBe(0);
    expect(q.monthly).toBe(0);
  });
});

describe('depositDue', () => {
  it('defaults to 10% of the sale amount', () => {
    expect(depositDue({}, 24500)).toBe(2450);
  });

  it('uses a percentage the dealer sets', () => {
    expect(depositDue({ depositPct: 20 }, 10000)).toBe(2000);
  });

  it('a flat deposit overrides the percentage', () => {
    expect(depositDue({ depositPct: 10, depositFlat: 500 }, 24500)).toBe(500);
  });

  it('caps a flat deposit at the sale amount so it can never exceed the price', () => {
    expect(depositDue({ depositFlat: 500 }, 300)).toBe(300);
  });
});

describe('payOptions', () => {
  it('enquiry is always available; deposit and full are opt-in per dealership', () => {
    expect(payOptions({})).toEqual({ enquiry: true, deposit: false, full: false });
    expect(payOptions({ acceptDeposit: true, acceptFull: true })).toEqual({
      enquiry: true, deposit: true, full: true,
    });
  });
});

describe('saleActions', () => {
  it('defaults to a real forecourt shape: enquiry, test drives and part exchange on, nothing that charges a card', () => {
    expect(saleActions({}, {})).toEqual({
      enquiry: true, testDrive: true, reserve: false, finance: false, partExchange: true, full: false,
    });
  });

  it('only offers finance when the dealership, the vehicle and the price all agree', () => {
    const dealership = { financeEnabled: true };
    expect(saleActions(dealership, { financeAvailable: true, price: 24500 }).finance).toBe(true);
    expect(saleActions(dealership, { financeAvailable: false, price: 24500 }).finance).toBe(false);
    expect(saleActions(dealership, { financeAvailable: true, price: 0 }).finance).toBe(false);
    expect(saleActions({ financeEnabled: false }, { financeAvailable: true, price: 24500 }).finance).toBe(false);
  });

  it('a dealer can switch off test drives and part exchange', () => {
    const actions = saleActions({ testDrives: false, partExchange: false }, {});
    expect(actions.testDrive).toBe(false);
    expect(actions.partExchange).toBe(false);
  });
});
