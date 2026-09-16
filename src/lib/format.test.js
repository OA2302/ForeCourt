import { groupDateRanges } from './format';

describe('groupDateRanges', () => {
  it('collapses consecutive days into one range', () => {
    expect(groupDateRanges(['2026-09-20', '2026-09-21', '2026-09-22'])).toEqual([
      { from: '2026-09-20', to: '2026-09-22' },
    ]);
  });

  it('keeps separate runs apart', () => {
    expect(groupDateRanges(['2026-09-20', '2026-09-21', '2026-10-03'])).toEqual([
      { from: '2026-09-20', to: '2026-09-21' },
      { from: '2026-10-03', to: '2026-10-03' },
    ]);
  });

  it('sorts and de-duplicates before grouping', () => {
    expect(groupDateRanges(['2026-09-22', '2026-09-20', '2026-09-21', '2026-09-21'])).toEqual([
      { from: '2026-09-20', to: '2026-09-22' },
    ]);
  });

  it('returns nothing for an empty list', () => {
    expect(groupDateRanges([])).toEqual([]);
  });

  it('spans a month boundary correctly', () => {
    expect(groupDateRanges(['2026-09-29', '2026-09-30', '2026-10-01'])).toEqual([
      { from: '2026-09-29', to: '2026-10-01' },
    ]);
  });
});
