import { addMonths, monthKey } from './month-key';

export type Direction = 'in' | 'out';

/** A withdrawal or a deposit, entered by hand or imported. Amount in cents, positive. */
export interface Move {
  id: string;
  direction: Direction;
  label: string;
  amount: number;
  occurredOn: string;
  source: 'app' | 'import';
  createdBy: string | null;
}

/** A month as the treasury sees it: its delta goes in once it is closed. */
export interface ClosedMonth {
  key: string;
  closed: boolean;
  /** Cents. */
  delta: number;
}

export interface Opening {
  /** Cents. */
  amount: number;
  /** The month the treasury starts from, if set: earlier months and moves do not count. */
  monthKey: string | null;
}

export type TreasuryEntry =
  | { kind: 'opening'; date: string | null; amount: number }
  | { kind: 'carry'; date: string; amount: number; monthKey: string }
  | { kind: 'move'; date: string; amount: number; move: Move };

/** The date a month's delta is carried over: it closes on the 5th of the next month at midnight. */
export function carryDate(monthKey: string): string {
  return `${addMonths(monthKey, 1)}-06`;
}

/**
 * Everything that makes up the treasury, newest first: the carry-over of each
 * closed month, the moves and the opening balance. Their sum is the balance.
 */
export function treasuryHistory(
  opening: Opening,
  months: ClosedMonth[],
  moves: Move[],
): TreasuryEntry[] {
  const start = opening.monthKey;
  const entries: TreasuryEntry[] = [
    ...months
      .filter((m) => m.closed && (!start || m.key >= start))
      .map((m) => ({
        kind: 'carry' as const,
        date: carryDate(m.key),
        amount: m.delta,
        monthKey: m.key,
      })),
    ...moves
      .filter((move) => !start || move.occurredOn >= `${start}-01`)
      .map((move) => ({
        kind: 'move' as const,
        date: move.occurredOn,
        amount: move.direction === 'in' ? move.amount : -move.amount,
        move,
      })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  if (opening.amount !== 0 || entries.length === 0) {
    entries.push({ kind: 'opening', date: start ? `${start}-01` : null, amount: opening.amount });
  }
  return entries;
}

/** The day the history starts, if any entry has one: it ends with the oldest. */
export function oldestDate(entries: readonly TreasuryEntry[]): string | null {
  return entries.filter((e) => e.date !== null).at(-1)?.date ?? null;
}

export function balanceOf(entries: TreasuryEntry[]): number {
  return entries.reduce((sum, e) => sum + e.amount, 0);
}

/** The balance at the end of each given month ("2026-12"), from the history. */
export function balancesAt(entries: TreasuryEntry[], keys: string[]): number[] {
  return keys.map((key) => {
    const end = `${addMonths(key, 1)}-01`;
    return entries
      .filter((e) => e.date === null || e.date < end)
      .reduce((sum, e) => sum + e.amount, 0);
  });
}

/**
 * The month whose carry-over is near enough to forecast: the current one from
 * the 20th, then still that one until it closes, on the 5th of the next.
 */
export function monthToForecast(today: Date): string | null {
  const current = monthKey(today);
  if (today.getDate() >= 20) {
    return current;
  }
  return today.getDate() <= 5 ? addMonths(current, -1) : null;
}

/**
 * The balance once an open month is carried over, given what it is expected to
 * leave. The months after it do not count: they are carried over later.
 */
export function forecastBalance(entries: TreasuryEntry[], key: string, delta: number): number {
  return balancesAt(entries, [addMonths(key, 1)])[0] + delta;
}
