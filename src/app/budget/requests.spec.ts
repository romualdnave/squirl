import { requestFor } from './requests';

describe('requestFor', () => {
  const base = {
    monthKey: '2027-01',
    today: '2026-12-10',
    source: 'app' as const,
    splitMode: 'prorata' as const,
    mine: false,
    planned: false,
    income: null,
    share: null,
  };

  it('asks for a missing income until the day before the last 3 days of the month before', () => {
    expect(requestFor(base)).toBe('income');
    expect(requestFor({ ...base, today: '2026-12-28' })).toBe('income');
    expect(requestFor({ ...base, today: '2026-12-29' })).toBeNull();
    expect(requestFor({ ...base, today: '2027-01-03' })).toBeNull();
  });

  it('asks for an unpaid share until the 1st', () => {
    const share = { ...base, income: 225000 };
    expect(requestFor(share)).toBeNull();
    expect(requestFor({ ...share, share: 'due' })).toBe('share');
    expect(requestFor({ ...share, share: 'partial', today: '2026-12-31' })).toBe('share');
    expect(requestFor({ ...share, share: 'due', today: '2027-01-01' })).toBeNull();
    expect(requestFor({ ...share, share: 'paid' })).toBeNull();
    expect(requestFor({ ...share, share: 'over' })).toBeNull();
  });

  it('in halves or by hand, only the share', () => {
    expect(requestFor({ ...base, splitMode: 'equal', share: 'due' })).toBe('share');
    expect(requestFor({ ...base, splitMode: 'manual' })).toBeNull();
  });

  it('never oneself, a planned member nor an imported month', () => {
    expect(requestFor({ ...base, mine: true })).toBeNull();
    expect(requestFor({ ...base, planned: true })).toBeNull();
    expect(requestFor({ ...base, source: 'import' })).toBeNull();
  });
});
