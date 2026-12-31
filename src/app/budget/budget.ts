/**
 * The budget rules of the specification (section 4), on integer cents.
 * Pure functions: everything the screens show is derived from the rows here.
 */

/** "catchup": a line Squirl adds to bring a negative treasury back to 0. */
export type Kind = 'charge' | 'envelope' | 'saving' | 'pot' | 'catchup';

export interface Line {
  id: string;
  parentId: string | null;
  categoryId: string | null;
  label: string;
  kind: Kind;
  /** Cents. Ignored for a line with sub-lines. */
  budget: number;
  comment: string | null;
  position: number;
  recurring: boolean;
  /** Declared paid by a member, whatever was spent. No effect on an envelope. */
  settled: boolean;
}

export interface Payment {
  id: string;
  lineId: string;
  /** Cents; negative for a refund. */
  amount: number;
  paidOn: string;
  label: string | null;
  createdBy: string | null;
}

export interface Receipt {
  id: string;
  label: string;
  /** Cents, positive. */
  amount: number;
  receivedOn: string;
}

export interface Category {
  id: string;
  name: string;
  /** In the household's order; each member may have their own (see `Categories`). */
  position: number;
}

/** "catchup": a catch-up line, on which no payment is expected. */
export type Status = 'none' | 'todo' | 'partial' | 'paid' | 'over' | 'unbudgeted' | 'catchup';

/**
 * Status of a line or sub-line from its budget and paid amount (spec §4), and
 * whether it was declared paid. An overrun shows either way.
 */
export function statusOf(budget: number, paid: number, settled = false): Status {
  if (budget === 0) {
    return paid === 0 ? 'none' : 'unbudgeted';
  }
  if (paid > budget) {
    return 'over';
  }
  if (settled || paid === budget) {
    return 'paid';
  }
  return paid <= 0 ? 'todo' : 'partial';
}

/** A line is settled when nothing is left to pay on it. */
export function isSettled(status: Status): boolean {
  return (
    status === 'paid' ||
    status === 'over' ||
    status === 'unbudgeted' ||
    status === 'none' ||
    status === 'catchup'
  );
}

export interface LineView {
  line: Line;
  /** Sub-lines, by position. Empty for a simple line. */
  children: LineView[];
  /** The line's own payments (empty for a line with sub-lines). */
  payments: Payment[];
  budget: number;
  paid: number;
  /** Budget − paid: positive is left to pay, negative is an overrun. */
  delta: number;
  status: Status;
  /** A sub-line is over budget, even if the line's total is not. */
  childOver: boolean;
}

function byPosition(a: Line, b: Line): number {
  return a.position - b.position || a.label.localeCompare(b.label);
}

function byDateDesc(a: Payment, b: Payment): number {
  return b.paidOn.localeCompare(a.paidOn);
}

/** Builds the top-level lines of a month, each with its sub-lines and totals. */
export function buildLines(lines: Line[], payments: Payment[]): LineView[] {
  const paymentsOf = new Map<string, Payment[]>();
  for (const payment of payments) {
    const list = paymentsOf.get(payment.lineId) ?? [];
    list.push(payment);
    paymentsOf.set(payment.lineId, list);
  }

  const simple = (line: Line): LineView => {
    const own = (paymentsOf.get(line.id) ?? []).sort(byDateDesc);
    const paid = own.reduce((sum, p) => sum + p.amount, 0);
    return {
      line,
      children: [],
      payments: own,
      budget: line.budget,
      paid,
      delta: line.budget - paid,
      status:
        line.kind === 'catchup'
          ? 'catchup'
          : statusOf(line.budget, paid, line.settled && line.kind !== 'envelope'),
      childOver: false,
    };
  };

  return lines
    .filter((line) => line.parentId === null)
    .sort(byPosition)
    .map((line) => {
      const children = lines
        .filter((child) => child.parentId === line.id)
        .sort(byPosition)
        .map(simple);
      if (children.length === 0) {
        return simple(line);
      }
      const budget = children.reduce((sum, c) => sum + c.budget, 0);
      const paid = children.reduce((sum, c) => sum + c.paid, 0);
      return {
        line,
        children,
        payments: [],
        budget,
        paid,
        delta: budget - paid,
        // Nothing left to pay on any sub-line: neither on the line.
        status: statusOf(
          budget,
          paid,
          children.every((c) => isSettled(c.status)),
        ),
        childOver: children.some((c) => c.status === 'over'),
      };
    });
}

export interface MonthTotals {
  budget: number;
  /** Sum of what was paid on the lines, refunds included. */
  paidLines: number;
  receipts: number;
  /** Paid on the lines minus receipts, like the TOTAL row of the sheet. */
  paid: number;
  /** Budget − paid. */
  delta: number;
  lines: number;
  settled: number;
  todo: number;
  over: number;
}

export function monthTotals(views: LineView[], receipts: Receipt[]): MonthTotals {
  const budget = views.reduce((sum, v) => sum + v.budget, 0);
  const paidLines = views.reduce((sum, v) => sum + v.paid, 0);
  const received = receipts.reduce((sum, r) => sum + r.amount, 0);
  return {
    budget,
    paidLines,
    receipts: received,
    paid: paidLines - received,
    delta: budget - (paidLines - received),
    lines: views.length,
    settled: views.filter((v) => isSettled(v.status)).length,
    todo: views.filter((v) => matchesFilter(v, 'todo')).length,
    over: views.filter((v) => matchesFilter(v, 'over')).length,
  };
}

export type Filter = 'all' | 'todo' | 'over';

export function matchesFilter(view: LineView, filter: Filter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'todo':
      return view.status === 'todo' || view.status === 'partial';
    case 'over':
      return view.status === 'over' || view.childOver;
  }
}

export interface CategoryGroup {
  /** null for the lines without a category, listed last. */
  category: Category | null;
  lines: LineView[];
  budget: number;
}

/** Groups lines by category, in the order the categories are given; empty groups are left out. */
export function groupByCategory(views: LineView[], categories: Category[]): CategoryGroup[] {
  const known = new Set(categories.map((s) => s.id));
  const groups: CategoryGroup[] = categories
    .map((category): { category: Category | null; lines: LineView[] } => ({
      category,
      lines: views.filter((v) => v.line.categoryId === category.id),
    }))
    .concat({
      category: null,
      lines: views.filter((v) => v.line.categoryId === null || !known.has(v.line.categoryId)),
    })
    .filter((g) => g.lines.length > 0)
    .map((g) => ({ ...g, budget: g.lines.reduce((sum, v) => sum + v.budget, 0) }));
  return groups;
}

/** A payment to create: which line or sub-line, and how much (cents). */
export interface PaymentDraft {
  lineId: string;
  amount: number;
}

/**
 * What "Mark all as paid" creates on a line with sub-lines: one payment per
 * sub-line still to pay that has none yet, equal to its budget.
 */
export function toMarkAllPaid(view: LineView): PaymentDraft[] {
  return view.children
    .filter((child) => child.payments.length === 0 && child.status === 'todo')
    .map((child) => ({ lineId: child.line.id, amount: child.budget }));
}

/** Today's date in the browser's time zone, as the database stores it: "2026-12-03". */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * What a month still open is expected to leave, in cents: whatever is left to
 * pay is taken as spent, so only overruns, receipts and a catch-up count. Money
 * saved shows once the month is carried over, never before.
 */
export function expectedDelta(lines: readonly LineView[], receipts: readonly Receipt[]): number {
  const leaves = lines.flatMap((l) => (l.children.length > 0 ? l.children : [l]));
  return (
    leaves.reduce((sum, l) => sum + (l.status === 'catchup' ? l.delta : Math.min(0, l.delta)), 0) +
    receipts.reduce((sum, r) => sum + r.amount, 0)
  );
}
