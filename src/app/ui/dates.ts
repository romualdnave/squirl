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

/**
 * "dimanche 6 décembre, 9 h 12" or "Sunday 6 December, 9:12": a moment within
 * the next days, such as when an invitation expires. Local time.
 */
export function dayTime(date: Date, locale: string): string {
  const fr = locale.startsWith('fr');
  let day = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  if (fr && date.getDate() === 1) {
    day = day.replace(/(^|\s)1(?=\s)/, '$11er');
  }
  const time = fr
    ? `${date.getHours()} h ${String(date.getMinutes()).padStart(2, '0')}`
    : new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
  return `${day}, ${time}`;
}
