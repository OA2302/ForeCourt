import { planState, isLapsed, needsAttention, CYCLE_DAYS, GRACE_DAYS } from './subscription';

const DAY = 86_400_000;
const NOW = Date.parse('2026-09-21T12:00:00Z');

/** A dealership whose renewal date is `days` from NOW (negative = in the past). */
const at = (days, extra = {}) => ({
  plan: 'growth',
  planRenewsAt: new Date(NOW + days * DAY).toISOString(),
  ...extra,
});

describe('planState', () => {
  it('says nothing about a free plan', () => {
    expect(planState({ plan: 'free', planRenewsAt: null }, NOW).state).toBe('none');
  });

  it('says nothing about a paid plan with no renewal date', () => {
    // Seeded showrooms and staff-granted plans have no date — silence means
    // "not billed", not "overdue", and must never hide a storefront.
    expect(planState({ plan: 'scale', planRenewsAt: null }, NOW).state).toBe('none');
  });

  it('is quiet while the renewal is more than a week out', () => {
    expect(planState(at(20), NOW).state).toBe('active');
  });

  it('warns once the renewal is within a week', () => {
    const s = planState(at(5), NOW);
    expect(s.state).toBe('due');
    expect(s.days).toBe(5);
  });

  it('counts part of a day as a whole day left', () => {
    expect(planState(at(0.25), NOW).days).toBe(1);
  });

  it('gives two days of grace after the date passes', () => {
    const s = planState(at(-0.5), NOW);
    expect(s.state).toBe('grace');
    expect(s.days).toBe(2);
    expect(planState(at(-1.5), NOW).state).toBe('grace');
  });

  it('is still in grace at the last hour', () => {
    expect(planState(at(-(GRACE_DAYS) + 0.04), NOW).state).toBe('grace');
  });

  it('lapses once the two grace days are up', () => {
    expect(planState(at(-2.01), NOW).state).toBe('lapsed');
  });

  it('honours a staff override regardless of the date', () => {
    expect(planState(at(20, { planStatus: 'lapsed' }), NOW).state).toBe('lapsed');
  });

  it('survives a nonsense date instead of hiding the storefront', () => {
    expect(planState({ plan: 'growth', planRenewsAt: 'not a date' }, NOW).state).toBe('none');
  });

  it('reports when the storefront goes dark', () => {
    const s = planState(at(3), NOW);
    expect(s.endsAt).toBe(s.renewsAt + GRACE_DAYS * DAY);
  });
});

describe('isLapsed', () => {
  it('is false through the grace days and true after them', () => {
    expect(isLapsed(at(-1.9), NOW)).toBe(false);
    expect(isLapsed(at(-3), NOW)).toBe(true);
  });

  it('never hides a free storefront', () => {
    expect(isLapsed({ plan: 'free', planRenewsAt: new Date(NOW - 99 * DAY).toISOString() }, NOW)).toBe(false);
  });
});

describe('needsAttention', () => {
  it('covers everything the dealer should act on', () => {
    expect(['due', 'grace', 'lapsed'].every(needsAttention)).toBe(true);
    expect(['none', 'active'].some(needsAttention)).toBe(false);
  });
});

it('bills on a 31-day cycle', () => {
  expect(CYCLE_DAYS).toBe(31);
});
