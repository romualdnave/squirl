import { dayMonth } from './dates';

describe('dayMonth', () => {
  it('writes a day and a month', () => {
    expect(dayMonth('2026-12-03', 'fr-FR')).toBe('3 déc.');
    expect(dayMonth('2026-12-03', 'en-GB')).toBe('3 Dec');
  });

  it('writes the first day "1er" in French', () => {
    expect(dayMonth('2027-01-01', 'fr-FR', true)).toBe('1er janvier');
    expect(dayMonth('2026-12-01', 'fr-FR')).toBe('1er déc.');
    expect(dayMonth('2026-12-01', 'en-GB', true)).toBe('1 December');
  });
});
