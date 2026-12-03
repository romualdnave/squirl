/**
 * "3 déc." or "1er décembre" (French writes the first day "1er"); "Dec 3" or
 * "December 1" in English. `date` is a day such as "2026-12-03".
 */
export function dayMonth(date: string, locale: string, long = false): string {
  const [year, month, day] = date.split('-').map(Number);
  const text = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: long ? 'long' : 'short',
  }).format(new Date(year, month - 1, day));
  return locale.startsWith('fr') && day === 1 ? text.replace(/^1(?=\s)/, '1er') : text;
}
