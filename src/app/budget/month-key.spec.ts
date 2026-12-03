import {
  addMonths,
  dateToKey,
  isMonthKey,
  keyToDate,
  monthKey,
  monthName,
  monthOnly,
  monthToPrepare,
} from './month-key';

describe('month keys', () => {
  it('converts between dates, keys and database dates', () => {
    expect(monthKey(new Date(2026, 11, 3))).toBe('2026-12');
    expect(keyToDate('2026-12')).toBe('2026-12-01');
    expect(dateToKey('2027-01-01')).toBe('2027-01');
    expect(isMonthKey('2026-12')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('nope')).toBe(false);
  });

  it('moves across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2024-09', 27)).toBe('2026-12');
  });

  it('names months in the user language', () => {
    expect(monthName('2026-12', 'fr-FR')).toBe('Décembre 2026');
    expect(monthName('2027-01', 'en-GB')).toBe('January 2027');
    expect(monthOnly('2027-01', 'fr-FR')).toBe('janvier');
    expect(monthName('2027-01', 'fr-FR', true)).toBe('janvier 2027');
  });
});

describe('monthToPrepare', () => {
  it('offers the current month to a new household', () => {
    expect(monthToPrepare([], new Date(2026, 11, 3))).toBe('2026-12');
  });

  it('offers the current month when it started without being prepared', () => {
    expect(monthToPrepare(['2026-11'], new Date(2027, 0, 2))).toBe('2027-01');
  });

  it('offers the next month from the 20th', () => {
    expect(monthToPrepare(['2026-11', '2026-12'], new Date(2026, 11, 19))).toBeNull();
    expect(monthToPrepare(['2026-11', '2026-12'], new Date(2026, 11, 20))).toBe('2027-01');
  });

  it('offers nothing once the next month exists', () => {
    expect(monthToPrepare(['2026-12', '2027-01'], new Date(2026, 11, 28))).toBeNull();
  });
});
