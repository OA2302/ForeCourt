import { upgradeCredit, planPeriod, daysLeft, usableCredit } from './upgrade';

const NOW = Date.parse('2026-09-23T12:00:00Z');
const DAY = 86_400_000;
const at = (days) => new Date(NOW + days * DAY).toISOString();

const paidStarter = (left, over = {}) => ({
  dealership: { plan: 'starter', planStatus: 'active', planRenewsAt: at(left), planReference: 'FC-1' },
  lastPayment: {
    kind: 'plan', status: 'paid', reference: 'FC-1', amount: 49, currency: 'USD',
    detail: { plan: 'starter', term: 'month' },
  },
  toPlan: 'growth', currency: 'USD', now: NOW, ...over,
});

describe('what comes off an upgrade', () => {
  it('takes the unused share of the month off, in whole units', () => {
    expect(upgradeCredit(paidStarter(31))).toBe(49);   // none of it used
    expect(upgradeCredit(paidStarter(15))).toBe(23);   // 49 × 15 / 31
    expect(upgradeCredit(paidStarter(14))).toBe(22);   // no cliff at 15 days any more
    expect(upgradeCredit(paidStarter(3))).toBe(4);
  });

  it('never gives back more than the month cost', () => {
    expect(upgradeCredit(paidStarter(60))).toBe(49);   // renewed early: only the latest month counts
  });

  it('gives nothing on the free first month, because nothing was paid', () => {
    const c = paidStarter(25);
    c.dealership.planReference = null;
    expect(upgradeCredit(c)).toBe(0);
  });

  it('gives nothing for moving down, or staying put', () => {
    const c = paidStarter(25);
    expect(upgradeCredit({ ...c, toPlan: 'starter' })).toBe(0);
    expect(upgradeCredit({ ...c, toPlan: 'free' })).toBe(0);
  });

  it('gives nothing to a cancelled or lapsed plan', () => {
    const c = paidStarter(25);
    c.dealership.planStatus = 'cancelled';
    expect(upgradeCredit(c)).toBe(0);
    expect(upgradeCredit(paidStarter(-2))).toBe(0);
  });

  it('only counts the payment the plan was actually bought with', () => {
    const c = paidStarter(25);
    c.lastPayment.reference = 'FC-OTHER';
    expect(upgradeCredit(c)).toBe(0);
    const d = paidStarter(25);
    d.lastPayment.status = 'pending';
    expect(upgradeCredit(d)).toBe(0);
  });

  it('gives nothing when the billing currency has changed since', () => {
    expect(upgradeCredit({ ...paidStarter(25), currency: 'NGN' })).toBe(0);
  });

  it('counts what a month was worth, including a credit it used', () => {
    // Growth bought for 125 after 24 came off: that month was worth 149.
    const c = paidStarter(20, { toPlan: 'scale' });
    c.dealership.plan = 'growth';
    c.lastPayment.amount = 125;
    c.lastPayment.detail = { plan: 'growth', term: 'month', credit: 24 };
    expect(upgradeCredit(c)).toBe(96);               // 149 × 20 / 31
    c.lastPayment.detail.credit_void = true;
    expect(upgradeCredit(c)).toBe(80);               // 125 × 20 / 31
  });

  it('gives a yearly plan back the share of the year it has not used', () => {
    const c = paidStarter(73);
    c.lastPayment.amount = 539;
    c.lastPayment.detail.term = 'year';
    expect(upgradeCredit(c)).toBe(107);             // 539 × 73 / 365, rounded down
    c.dealership.planRenewsAt = at(5);
    expect(upgradeCredit(c)).toBe(7);               // no 15-day floor on a year
  });
});

describe('what a settled plan payment buys', () => {
  const dealer = (over = {}) => ({ plan: 'starter', planRenewsAt: at(20), planReference: 'FC-1', ...over });
  const pay = (over = {}) => ({ amount: 125, detail: { plan: 'growth', term: 'month', credit: 24, credit_from: 'starter', credit_ref: 'FC-1' }, ...over });

  it('starts a paid upgrade today, for a full month', () => {
    expect(planPeriod({ dealership: dealer(), payment: pay(), price: 149, now: NOW }))
      .toEqual({ from: NOW, days: 31, voided: false });
  });

  it('starts a paid upgrade today even with no credit, and the rest ends', () => {
    const p = pay({ amount: 149, detail: { plan: 'growth', term: 'month' } });
    expect(planPeriod({ dealership: dealer({ planRenewsAt: at(9) }), payment: p, price: 149, now: NOW }).from).toBe(NOW);
  });

  it('keeps the free days when upgrading during the free first month', () => {
    const p = pay({ amount: 149, detail: { plan: 'growth', term: 'month' } });
    const r = planPeriod({ dealership: dealer({ planReference: null }), payment: p, price: 149, now: NOW });
    expect(r.from).toBe(Date.parse(at(20)));
  });

  it('adds a renewal on to what is left', () => {
    const p = pay({ amount: 49, detail: { plan: 'starter', term: 'month' } });
    expect(planPeriod({ dealership: dealer(), payment: p, price: 49, now: NOW }).from).toBe(Date.parse(at(20)));
  });

  it('buys nothing when short and it never had a credit', () => {
    const p = pay({ amount: 1, detail: { plan: 'growth', term: 'month' } });
    expect(planPeriod({ dealership: dealer(), payment: p, price: 149, now: NOW })).toBeNull();
  });

  it('honours a second upgrade paid on the same credit for only what it covers', () => {
    // The first one already moved them to Growth, so this credit is spent.
    const r = planPeriod({ dealership: dealer({ plan: 'growth', planReference: 'FC-2' }), payment: pay(), price: 149, now: NOW });
    expect(r.voided).toBe(true);
    expect(r.days).toBe(26);                          // 31 × 125 / 149
  });
});

describe('the part of a credit a plan can use', () => {
  it('never lets a payment fall to nothing', () => {
    expect(usableCredit(24, 149)).toBe(24);
    expect(usableCredit(443, 149)).toBe(148);        // a big yearly credit on a monthly plan
    expect(usableCredit(0, 149)).toBe(0);
  });
});

describe('days left', () => {
  it('counts whole days and never goes negative', () => {
    expect(daysLeft({ planRenewsAt: at(9.7) }, NOW)).toBe(9);
    expect(daysLeft({ planRenewsAt: at(-3) }, NOW)).toBe(0);
    expect(daysLeft({}, NOW)).toBe(0);
  });
});
