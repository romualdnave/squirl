import { monthKey, monthOnly } from '../../budget/month-key';
import { MessageKey } from '../../core/i18n/messages';
import { dayMonth } from '../../ui/dates';

type Translate = (key: MessageKey, params?: Record<string, string>) => string;

const pad = (value: number) => String(value).padStart(2, '0');
const day = (date: Date) => `${monthKey(date)}-${pad(date.getDate())}`;

function yesterday(now: Date): string {
  return day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
}

/** Where a date goes in the list: today, yesterday, earlier this month, or its month. */
export function groupName(date: Date, now: Date, locale: string, t: Translate): string {
  if (day(date) >= day(now)) {
    return t('notif.today');
  }
  if (day(date) === yesterday(now)) {
    return t('notif.yesterday');
  }
  const month = monthOnly(monthKey(date), locale);
  return monthKey(date) === monthKey(now)
    ? t('notif.earlier', { month })
    : month.charAt(0).toUpperCase() + month.slice(1);
}

/** "08:42" today and yesterday, "5 déc. à 18:20" before. */
export function when(date: Date, now: Date, locale: string, t: Translate): string {
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return day(date) >= yesterday(now)
    ? time
    : t('notif.at', { date: dayMonth(day(date), locale), time });
}

/** Keeps an amount ("1 408,03 €") and a verb with its pronoun ("Versez-la") on one line. */
export function unbroken(text: string): string {
  return text.replace(/(\d) (?=\d{3}|€|%)/g, '$1\u00a0').replace(/ez-(?=la\b)/g, 'ez\u2060-\u2060');
}
