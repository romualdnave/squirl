/**
 * Months are identified by "YYYY-MM" in URLs and by their first day
 * ("YYYY-MM-01") in the database.
 */

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function isMonthKey(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function keyToDate(key: string): string {
  return `${key}-01`;
}

export function dateToKey(date: string): string {
  return date.slice(0, 7);
}

/** The month `count` months after `key` (negative for before). */
export function addMonths(key: string, count: number): string {
  const [year, month] = key.split('-').map(Number);
  const index = year * 12 + (month - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** "Décembre 2026" or "December 2026"; "décembre 2026" inside a sentence. */
export function monthName(key: string, locale: string, inSentence = false): string {
  const [year, month] = key.split('-').map(Number);
  const text = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  );
  return inSentence ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/** "décembre" or "December", for sentences such as "Prepare January". */
export function monthOnly(key: string, locale: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(year, month - 1, 1));
}

/** "déc." or "Dec", next to an amount. */
export function monthShort(key: string, locale: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(year, month - 1, 1));
}

/**
 * Which month the household home offers to prepare, if any: the current month
 * when the household has none yet or the latest one is older; the next month
 * from the 20th of the current one.
 */
export function monthToPrepare(existing: string[], today: Date): string | null {
  const current = monthKey(today);
  const latest = [...existing].sort().at(-1);
  if (!latest || latest < current) {
    return current;
  }
  const next = addMonths(current, 1);
  if (latest === current && today.getDate() >= 20) {
    return next;
  }
  return null;
}
