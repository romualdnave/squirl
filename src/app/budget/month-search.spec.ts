import { matchesMonth } from './month-search';

describe('matchesMonth', () => {
  it('finds a month by its name, its year or both', () => {
    expect(matchesMonth('Mars 2025', 'mars')).toBe(true);
    expect(matchesMonth('Mars 2025', '2025')).toBe(true);
    expect(matchesMonth('Mars 2025', '2025 mars')).toBe(true);
    expect(matchesMonth('Mars 2025', 'mars 2024')).toBe(false);
    expect(matchesMonth('Mars 2025', 'mai')).toBe(false);
  });

  it('ignores accents, case, spaces and unfinished words', () => {
    expect(matchesMonth('Février 2025', '  FEV 20 ')).toBe(true);
    expect(matchesMonth('Août 2025', 'aout')).toBe(true);
    expect(matchesMonth('Aout 2025', 'août')).toBe(true);
  });

  it('only looks at the start of words', () => {
    expect(matchesMonth('Mars 2025', '25')).toBe(false);
    expect(matchesMonth('Septembre 2025', 'embre')).toBe(false);
  });

  it('keeps every month without a search', () => {
    expect(matchesMonth('Mars 2025', '')).toBe(true);
    expect(matchesMonth('Mars 2025', '  ')).toBe(true);
  });
});
