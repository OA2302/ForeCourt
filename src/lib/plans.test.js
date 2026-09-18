import { planFor, visibleIds, overflowCount, downgradeConsequences, planChangePatch } from './plans';

const vehicle = (id, extra = {}) => ({ id, featured: false, createdAt: '2026-01-01', ...extra });

describe('planFor', () => {
  it('falls back to Free for a missing or unknown plan id', () => {
    expect(planFor({}).id).toBe('free');
    expect(planFor({ plan: 'nonsense' }).id).toBe('free');
    expect(planFor({ plan: 'growth' }).id).toBe('growth');
  });
});

describe('visibleIds', () => {
  it('keeps everything when the dealership is within its cap', () => {
    const vehicles = [vehicle('a'), vehicle('b')];
    const ids = visibleIds(vehicles, { plan: 'free' }); // free = 5 listings
    expect(ids).toEqual(new Set(['a', 'b']));
  });

  it('never caps a plan with unlimited listings', () => {
    const vehicles = Array.from({ length: 200 }, (_, i) => vehicle(`v${i}`));
    expect(visibleIds(vehicles, { plan: 'scale' }).size).toBe(200);
  });

  it('keeps featured listings over non-featured ones when over the cap', () => {
    const vehicles = [
      vehicle('old-featured', { featured: true, createdAt: '2020-01-01' }),
      vehicle('new-1', { createdAt: '2026-01-03' }),
      vehicle('new-2', { createdAt: '2026-01-02' }),
      vehicle('new-3', { createdAt: '2026-01-01' }),
      vehicle('oldest', { createdAt: '2019-01-01' }),
      vehicle('older', { createdAt: '2018-01-01' }),
    ];
    // free plan = 5 listings, so exactly one drops
    const ids = visibleIds(vehicles, { plan: 'free' });
    expect(ids.size).toBe(5);
    expect(ids.has('old-featured')).toBe(true); // featured always wins a slot
    expect(ids.has('older')).toBe(false);        // oldest non-featured loses out
  });
});

describe('overflowCount', () => {
  it('is zero within the cap, and the difference over it', () => {
    const vehicles = Array.from({ length: 7 }, (_, i) => vehicle(`v${i}`));
    expect(overflowCount(vehicles.slice(0, 5), { plan: 'free' })).toBe(0);
    expect(overflowCount(vehicles, { plan: 'free' })).toBe(2);
  });

  it('is always zero on an unlimited plan', () => {
    const vehicles = Array.from({ length: 500 }, (_, i) => vehicle(`v${i}`));
    expect(overflowCount(vehicles, { plan: 'scale' })).toBe(0);
  });
});

describe('downgradeConsequences', () => {
  it('is empty moving to a plan that changes nothing', () => {
    const dealership = { plan: 'free', modes: { sale: true, rent: false }, acceptDeposit: false, financeEnabled: false };
    expect(downgradeConsequences(dealership, [vehicle('a')], planFor({ plan: 'starter' }))).toEqual([]);
  });

  it('warns about listings that would stop showing', () => {
    const dealership = { plan: 'growth', modes: { sale: true, rent: false } };
    const vehicles = Array.from({ length: 8 }, (_, i) => vehicle(`v${i}`));
    const msgs = downgradeConsequences(dealership, vehicles, planFor({ plan: 'free' }));
    expect(msgs.some((m) => m.includes('3 of your 8 listings'))).toBe(true);
  });

  it('warns when deposits/full payment would be turned off', () => {
    const dealership = { plan: 'starter', modes: { sale: true, rent: false }, acceptDeposit: true };
    const msgs = downgradeConsequences(dealership, [], planFor({ plan: 'free' }));
    expect(msgs.some((m) => /deposit/i.test(m))).toBe(true);
  });

  it('warns when rentals would be turned off', () => {
    const dealership = { plan: 'growth', modes: { sale: true, rent: true } };
    const msgs = downgradeConsequences(dealership, [], planFor({ plan: 'starter' }));
    expect(msgs.some((m) => /rent/i.test(m))).toBe(true);
  });

  it('only Scale includes the chat assistant', () => {
    expect(['free', 'starter', 'growth'].map((id) => planFor({ plan: id }).assistant)).toEqual([false, false, false]);
    expect(planFor({ plan: 'scale' }).assistant).toBe(true);
  });

  it('warns that the assistant goes when moving off Scale', () => {
    const msgs = downgradeConsequences({ plan: 'scale', modes: { sale: true } }, [], planFor({ plan: 'growth' }));
    expect(msgs.some((m) => /assistant/i.test(m))).toBe(true);
  });

  it('does not mention the assistant when it was never there', () => {
    const msgs = downgradeConsequences({ plan: 'growth', modes: { sale: true } }, [], planFor({ plan: 'starter' }));
    expect(msgs.some((m) => /assistant/i.test(m))).toBe(false);
  });

  it('warns when finance would be turned off', () => {
    const dealership = { plan: 'growth', modes: { sale: true, rent: false }, financeEnabled: true };
    const msgs = downgradeConsequences(dealership, [], planFor({ plan: 'starter' }));
    expect(msgs.some((m) => /finance/i.test(m))).toBe(true);
  });
});

describe('planChangePatch', () => {
  it('only carries the plan id when nothing needs turning off', () => {
    const dealership = { plan: 'free', modes: { sale: true, rent: false }, acceptDeposit: false, financeEnabled: false };
    expect(planChangePatch(dealership, planFor({ plan: 'starter' }))).toEqual({ plan: 'starter' });
  });

  it('turns off deposits and full payment moving to a plan without them', () => {
    const dealership = { plan: 'starter', modes: { sale: true, rent: false }, acceptDeposit: true, acceptFull: true };
    expect(planChangePatch(dealership, planFor({ plan: 'free' }))).toEqual({
      plan: 'free', acceptDeposit: false, acceptFull: false,
    });
  });

  it('turns off renting without touching selling', () => {
    const dealership = { plan: 'growth', modes: { sale: true, rent: true } };
    expect(planChangePatch(dealership, planFor({ plan: 'starter' }))).toEqual({
      plan: 'starter', modes: { sale: true, rent: false },
    });
  });

  it('turns off finance moving down from growth', () => {
    const dealership = { plan: 'growth', modes: { sale: true, rent: false }, financeEnabled: true };
    expect(planChangePatch(dealership, planFor({ plan: 'starter' }))).toEqual({
      plan: 'starter', financeEnabled: false,
    });
  });
});
