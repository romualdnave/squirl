import { SharePayment, shareStatus } from './shares';
import { SplitMember, SplitMode, split } from './split';

/**
 * What the month says about its split:
 * - incomplete: incomes (or the manual percentage) to enter, `missing` being
 *   the members whose income is not there;
 * - due: `rests` left to pay by some members;
 * - over: `amount` paid too much, and nothing left to pay;
 * - paid: every share is paid;
 * - plain: nothing to say, only the way to the split.
 */
export type ShareEntry =
  | { state: 'incomplete'; mode: SplitMode; missing: string[] }
  | { state: 'due'; amount: number; rests: { userId: string; rest: number }[] }
  | { state: 'over'; amount: number }
  | { state: 'paid' }
  | { state: 'plain' };

/**
 * Asks for something only while there is someone to split with and the month is
 * open: once closed, its unpaid shares have banners of their own.
 */
export function shareEntry(options: {
  budget: number;
  mode: SplitMode;
  members: SplitMember[];
  payments: SharePayment[];
  source: 'app' | 'import';
  closed: boolean;
}): ShareEntry {
  const { budget, mode, members, payments, source, closed } = options;
  if (members.length < 2 || source === 'import') {
    return { state: 'plain' };
  }
  const parts = split(budget, mode, members);
  if (!parts) {
    return closed
      ? { state: 'plain' }
      : {
          state: 'incomplete',
          mode,
          missing: members.filter((m) => m.income === null).map((m) => m.userId),
        };
  }
  const statuses = parts.map((part) => ({
    userId: part.userId,
    ...shareStatus(part.share, part.userId, payments),
  }));
  const rests = statuses.filter((s) => s.rest > 0).map(({ userId, rest }) => ({ userId, rest }));
  if (rests.length) {
    return closed
      ? { state: 'plain' }
      : { state: 'due', amount: rests.reduce((sum, r) => sum + r.rest, 0), rests };
  }
  const over = statuses.reduce((sum, s) => sum + s.over, 0);
  if (over > 0) {
    return { state: 'over', amount: over };
  }
  return budget > 0 ? { state: 'paid' } : { state: 'plain' };
}
