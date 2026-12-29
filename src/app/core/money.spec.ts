import { formatCents, parseAmount, toCents, toEuros } from './money';

describe('parseAmount', () => {
  it.each([
    ['12', 1200],
    ['12,5', 1250],
    ['12.50', 1250],
    ['1 234,56', 123456],
    ['1 234,56 €', 123456],
    ['70,99-16', 5499],
    ['1406,5/12', 11721],
    ['2*(10+5)', 3000],
    ['-79,08', -7908],
    ['−79,08', -7908],
    ['0,1+0,2', 30],
    [',5', 50],
  ])('reads %j as %d cents', (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each(['', '   ', 'abc', '12,,5', '1/0', '(1+2', '1+', '12 € 3x'])('rejects %j', (input) => {
    expect(parseAmount(input)).toBeNull();
  });

  it.each([
    ['12.50', 1250],
    ['1,234', 123400],
    ['1,234.56', 123456],
    ['€1,234.56', 123456],
    ['1406.5/12', 11721],
    ['70.99-16', 5499],
  ])('reads %j in English as %d cents', (input, cents) => {
    expect(parseAmount(input, 'en-GB')).toBe(cents);
  });
});

describe('parseAmount limits', () => {
  it('accepts up to a million euros, either way', () => {
    expect(parseAmount('1 000 000')).toBe(100_000_000);
    expect(parseAmount('-1000000')).toBe(-100_000_000);
    expect(parseAmount('1000000,01')).toBeNull();
    expect(parseAmount('-1000000,01')).toBeNull();
  });
});

describe('formatCents', () => {
  it('formats in French with a non-breaking space', () => {
    expect(formatCents(123456, 'fr-FR')).toBe('1 234,56');
    expect(formatCents(-5, 'fr-FR')).toBe('−0,05');
  });

  it('formats in English', () => {
    expect(formatCents(123456, 'en-GB')).toBe('1,234.56');
  });

  it('adds the currency and the sign on request', () => {
    expect(formatCents(5620, 'fr-FR', { currency: true, sign: true })).toBe('+56,20 €');
    expect(formatCents(0, 'fr-FR', { sign: true })).toBe('0,00');
  });

  it('rounds to the euro on request, without a sign on 0', () => {
    const round = { currency: true, round: true };
    expect(formatCents(123456, 'fr-FR', round).replace(/\s/g, ' ')).toBe('1 235 €');
    expect(formatCents(-24380, 'fr-FR', round).replace(/\s/g, ' ')).toBe('−244 €');
    expect(formatCents(-20, 'fr-FR', round).replace(/\s/g, ' ')).toBe('0 €');
  });
});

describe('cents conversion', () => {
  it('round-trips database values', () => {
    expect(toCents('1066.40')).toBe(106640);
    expect(toCents(0.29)).toBe(29);
    expect(toEuros(106640)).toBe(1066.4);
  });
});
