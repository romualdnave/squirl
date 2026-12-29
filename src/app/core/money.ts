/**
 * Money is handled in integer cents everywhere in the app, so sums never
 * drift. The database stores numeric(12,2); conversion happens at the edge.
 */

/** Converts a number of euros (as stored in the database) to cents. */
export function toCents(euros: number | string): number {
  return Math.round(Number(euros) * 100);
}

/** Converts cents back to a number of euros, for the database. */
export function toEuros(cents: number): number {
  return cents / 100;
}

const formatters = new Map<string, Intl.NumberFormat>();

/** Formats cents as an amount, e.g. 123456 → "1 234,56" (fr) or "1,234.56" (en). */
export function formatCents(
  cents: number,
  locale: string,
  options: { currency?: boolean; sign?: boolean; round?: boolean } = {},
): string {
  const key = `${locale}|${options.currency ? 1 : 0}|${options.sign ? 1 : 0}|${options.round ? 1 : 0}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      minimumFractionDigits: options.round ? 0 : 2,
      maximumFractionDigits: options.round ? 0 : 2,
      ...(options.currency ? { style: 'currency', currency: 'EUR' } : {}),
      ...(options.sign ? { signDisplay: 'exceptZero' } : {}),
    });
    formatters.set(key, formatter);
  }
  // `|| 0` turns the -0 a few negative cents round to into 0.
  const euros = options.round ? Math.round(cents / 100) || 0 : cents / 100;
  return formatter.format(euros).replace(/[  ]/g, ' ').replace(/-/g, '−'); // a real minus sign
}

/** The largest amount the database accepts, in cents: a million euros. */
const largest = 100_000_000;

/**
 * Evaluates an amount typed by the user and returns it in cents, or null when
 * the input is not a valid amount. Accepts spaces as thousands separators, an
 * optional euro sign, and simple arithmetic: + - * / and parentheses, e.g.
 * "70,99-16" or "1406,5/12". A dot is always a decimal separator; a comma is
 * one too in French, and a thousands separator in English ("1,234.56").
 * The result is rounded to the nearest cent; beyond a million euros it is not
 * valid, as in the database.
 */
export function parseAmount(input: string, locale = 'fr-FR'): number | null {
  const english = locale.toLowerCase().startsWith('en');
  const source = input
    .replace(/[\s  €]/g, '')
    .replace(/,/g, english ? '' : '.')
    .replace(/−/g, '-');
  if (!source) {
    return null;
  }
  let pos = 0;

  const peek = () => source[pos];

  function expression(): number {
    let value = term();
    while (peek() === '+' || peek() === '-') {
      const op = source[pos++];
      const right = term();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  function term(): number {
    let value = factor();
    while (peek() === '*' || peek() === '/' || peek() === 'x' || peek() === '×') {
      const op = source[pos++];
      const right = factor();
      if (op === '/') {
        if (right === 0) {
          throw new Error('division by zero');
        }
        value /= right;
      } else {
        value *= right;
      }
    }
    return value;
  }

  function factor(): number {
    if (peek() === '-') {
      pos++;
      return -factor();
    }
    if (peek() === '+') {
      pos++;
      return factor();
    }
    if (peek() === '(') {
      pos++;
      const value = expression();
      if (peek() !== ')') {
        throw new Error('missing parenthesis');
      }
      pos++;
      return value;
    }
    const match = /^\d+(\.\d+)?|^\.\d+/.exec(source.slice(pos));
    if (!match) {
      throw new Error('number expected');
    }
    pos += match[0].length;
    return Number(match[0]);
  }

  try {
    const value = expression();
    if (pos !== source.length || !Number.isFinite(value)) {
      return null;
    }
    const cents = Math.round(value * 100);
    return Math.abs(cents) <= largest ? cents : null;
  } catch {
    return null;
  }
}
