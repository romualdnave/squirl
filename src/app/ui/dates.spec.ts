import { dayMonth, dayTime } from './dates';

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

describe('dayTime', () => {
  it('writes the day and the time, French style', () => {
    expect(dayTime(new Date(2026, 11, 6, 9, 12), 'fr-FR')).toBe('dimanche 6 décembre, 9 h 12');
    expect(dayTime(new Date(2027, 0, 1, 18, 5), 'fr-FR')).toBe('vendredi 1er janvier, 18 h 05');
  });

  it('writes the day and the time in English', () => {
    expect(dayTime(new Date(2026, 11, 6, 9, 12), 'en-GB')).toBe('Sunday 6 December, 9:12');
  });
});
