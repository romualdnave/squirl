import { byYear } from './years';

describe('byYear', () => {
  it('groups months by year, latest first, keeping their order', () => {
    const months = ['2026-12', '2026-11', '2025-12', '2025-01', '2024-09'].map((key) => ({ key }));
    expect(byYear(months)).toEqual([
      { year: '2026', months: [{ key: '2026-12' }, { key: '2026-11' }] },
      { year: '2025', months: [{ key: '2025-12' }, { key: '2025-01' }] },
      { year: '2024', months: [{ key: '2024-09' }] },
    ]);
  });

  it('gives no group without months', () => {
    expect(byYear([])).toEqual([]);
  });
});
