import { ShareState } from './shares';
import { SplitMode } from './split';

/** What a member asks the other one for: their income (N8) or their share (N9). */
export type RequestKind = 'income' | 'share';

/** A request made from the split screen. */
export interface PushRequest {
  kind: RequestKind;
  toUser: string;
  /** "2026-12-10", the day it was made. */
  day: string;
  requestedAt: string;
}

/** The day `days` before `date`: "2027-01-01" − 3 → "2026-12-29". */
function minusDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day - days)).toISOString().slice(0, 10);
}

/**
 * What the card of another member offers to ask, today (spec §12.1, N8 and
 * N9). Their income while it is missing, in prorata mode, until the day before
 * the last 3 days of the month before: the daily reminders take over then.
 * Their share once the split is complete and while it is unpaid, until the
 * 1st, when the reminders start. Never oneself nor a planned member.
 */
export function requestFor(options: {
  monthKey: string;
  today: string;
  source: 'app' | 'import';
  splitMode: SplitMode;
  mine: boolean;
  planned: boolean;
  income: number | null;
  /** Where their share stands, once the split is complete. */
  share: ShareState | null;
}): RequestKind | null {
  if (options.mine || options.planned || options.source !== 'app') {
    return null;
  }
  const start = `${options.monthKey}-01`;
  if (options.splitMode === 'prorata' && options.income === null) {
    return options.today < minusDays(start, 3) ? 'income' : null;
  }
  if (options.share === 'due' || options.share === 'partial') {
    return options.today < start ? 'share' : null;
  }
  return null;
}
