import { Injectable, inject } from '@angular/core';
import { call } from '../core/call';
import { toCents, toEuros } from '../core/money';
import { Supabase } from '../core/supabase';
import { Kind, Line, Payment, PaymentDraft, Receipt, Category } from './budget';
import { Categories } from './categories';
import { dateToKey, keyToDate } from './month-key';
import { PushRequest, RequestKind } from './requests';
import { SharePayment } from './shares';
import { SplitMode } from './split';

export type { SplitMode } from './split';

/** A member's income and manual share for a month. Income in cents. */
export interface MonthIncome {
  userId: string;
  income: number | null;
  manualShare: number | null;
}

export interface MonthSummary {
  id: string;
  key: string;
  closed: boolean;
  locked: boolean;
  /** Cents. */
  budget: number;
  paid: number;
  receipts: number;
  delta: number;
}

/** An exceptional unlock of a closed month. */
export interface Unlock {
  by: string | null;
  at: string;
  relockedAt: string | null;
  reason: string | null;
}

export interface MonthData {
  id: string;
  key: string;
  splitMode: SplitMode;
  comment: string | null;
  /** "import" for a month written by the one-off import: its shares count as paid. */
  source: 'app' | 'import';
  /** Closed: from the 6th of the next month. */
  closed: boolean;
  /** Closed and not unlocked: read-only. */
  locked: boolean;
  /** Until when a closed month stays unlocked, if it is. */
  unlockedUntil: string | null;
  unlocks: Unlock[];
  lines: Line[];
  payments: Payment[];
  receipts: Receipt[];
  categories: Category[];
  /** Incomes and manual shares entered for the month. */
  incomes: MonthIncome[];
  /** The month's share payments ("Part versée"). */
  sharePayments: SharePayment[];
}

/** What a form gives to create or change a line. Budget in cents. */
export interface LineDraft {
  label: string;
  kind: Kind;
  categoryId: string | null;
  budget: number;
  comment: string | null;
  recurring: boolean;
}

/** What is decided while preparing a month, about the lines of the one before, by their ids. */
export interface PrepareChoices {
  /** The budgets that change, in cents. */
  budgets: ReadonlyMap<string, number>;
  /** The one-off lines to copy as well, for this month only. */
  takenBack: string[];
}

interface LineRow {
  id: string;
  parent_id: string | null;
  category_id: string | null;
  label: string;
  kind: Kind;
  budget: number;
  comment: string | null;
  position: number;
  recurring: boolean;
  settled: boolean;
  previous_budget: number | null;
}

interface PaymentRow {
  id: string;
  line_id: string;
  amount: number;
  paid_on: string;
  label: string | null;
  created_by: string | null;
}

const lineColumns =
  'id, parent_id, category_id, label, kind, budget, comment, position, recurring, settled, previous_budget';

function toLine(row: LineRow): Line {
  return {
    id: row.id,
    parentId: row.parent_id,
    categoryId: row.category_id,
    label: row.label,
    kind: row.kind,
    budget: toCents(row.budget),
    comment: row.comment,
    position: row.position,
    recurring: row.recurring,
    settled: row.settled,
    previousBudget: row.previous_budget === null ? null : toCents(row.previous_budget),
  };
}

/** Months of the signed-in account's household, read and written under row level security. */
@Injectable({ providedIn: 'root' })
export class Months {
  private readonly supabase = inject(Supabase);
  private readonly categories = inject(Categories);

  private get db() {
    return this.supabase.client;
  }

  /** Every month of the household with its totals, latest first. */
  async summaries(): Promise<MonthSummary[]> {
    const rows: {
      id: string;
      month: string;
      closed: boolean;
      locked: boolean;
      budget: number;
      paid: number;
      receipts: number;
      delta: number;
    }[] = await call(
      this.db
        .from('month_summaries')
        .select('id, month, closed, locked, budget, paid, receipts, delta')
        .order('month', { ascending: false }),
    );
    return rows.map((r) => ({
      id: r.id,
      key: dateToKey(r.month),
      closed: r.closed,
      locked: r.locked,
      budget: toCents(r.budget),
      paid: toCents(r.paid),
      receipts: toCents(r.receipts),
      delta: toCents(r.delta),
    }));
  }

  /** Prepares a month from the previous one (or empty) and returns its id. */
  async prepare(key: string, choices?: PrepareChoices): Promise<string> {
    return (await call(
      this.db.rpc('prepare_month', {
        p_month: keyToDate(key),
        p_budgets: Object.fromEntries(
          [...(choices?.budgets ?? [])].map(([id, budget]) => [id, toEuros(budget)]),
        ),
        p_extra: choices?.takenBack ?? [],
      }),
    )) as string;
  }

  /** Everything the month screen shows, or null when the month does not exist. */
  async load(key: string): Promise<MonthData | null> {
    const month: {
      id: string;
      split_mode: SplitMode;
      comment: string | null;
      source: 'app' | 'import';
      unlocked_until: string | null;
    } | null = await call(
      this.db
        .from('months')
        .select('id, split_mode, comment, source, unlocked_until')
        .eq('month', keyToDate(key))
        .maybeSingle(),
    );
    if (!month) {
      return null;
    }
    const [summary, lines, payments, receipts, categories, unlocks, incomes, sharePayments] =
      await Promise.all([
        call(this.db.from('month_summaries').select('locked, closed').eq('id', month.id).single()),
        call(this.db.from('lines').select(lineColumns).eq('month_id', month.id)),
        call(
          this.db
            .from('payments')
            .select('id, line_id, amount, paid_on, label, created_by, lines!inner(month_id)')
            .eq('lines.month_id', month.id)
            .order('created_at', { ascending: false }),
        ),
        call(
          this.db
            .from('receipts')
            .select('id, label, amount, received_on')
            .eq('month_id', month.id)
            .order('received_on')
            .order('created_at'),
        ),
        this.categories.ordered(),
        call(
          this.db
            .from('month_unlocks')
            .select('unlocked_by, unlocked_at, relocked_at, reason')
            .eq('month_id', month.id)
            .order('unlocked_at', { ascending: false }),
        ),
        this.incomes(month.id),
        this.sharePayments(month.id),
      ]);
    const state = summary as { locked: boolean; closed: boolean };
    return {
      id: month.id,
      key,
      splitMode: month.split_mode,
      comment: month.comment,
      source: month.source,
      closed: state.closed,
      locked: state.locked,
      unlockedUntil: state.closed && !state.locked ? month.unlocked_until : null,
      unlocks: (
        unlocks as {
          unlocked_by: string | null;
          unlocked_at: string;
          relocked_at: string | null;
          reason: string | null;
        }[]
      ).map((u) => ({
        by: u.unlocked_by,
        at: u.unlocked_at,
        relockedAt: u.relocked_at,
        reason: u.reason,
      })),
      lines: (lines as LineRow[]).map(toLine),
      payments: (payments as PaymentRow[]).map((p) => ({
        id: p.id,
        lineId: p.line_id,
        amount: toCents(p.amount),
        paidOn: p.paid_on,
        label: p.label,
        createdBy: p.created_by,
      })),
      receipts: (
        receipts as { id: string; label: string; amount: number; received_on: string }[]
      ).map((r) => ({
        id: r.id,
        label: r.label,
        amount: toCents(r.amount),
        receivedOn: r.received_on,
      })),
      categories,
      incomes,
      sharePayments,
    };
  }

  async addLine(monthId: string, draft: LineDraft, position: number): Promise<void> {
    await call(
      this.db.from('lines').insert({
        month_id: monthId,
        category_id: draft.categoryId,
        label: draft.label,
        kind: draft.kind,
        budget: toEuros(draft.budget),
        comment: draft.comment,
        recurring: draft.recurring,
        position,
      }),
    );
  }

  async updateLine(id: string, draft: Partial<LineDraft>): Promise<void> {
    const patch: Record<string, unknown> = {};
    if (draft.label !== undefined) patch['label'] = draft.label;
    if (draft.kind !== undefined) patch['kind'] = draft.kind;
    if (draft.categoryId !== undefined) patch['category_id'] = draft.categoryId;
    if (draft.budget !== undefined) patch['budget'] = toEuros(draft.budget);
    if (draft.comment !== undefined) patch['comment'] = draft.comment;
    if (draft.recurring !== undefined) patch['recurring'] = draft.recurring;
    await call(this.db.from('lines').update(patch).eq('id', id));
  }

  async deleteLine(id: string): Promise<void> {
    await call(this.db.from('lines').delete().eq('id', id));
  }

  /** Adds a sub-line; payments already on the line move onto an `otherLabel` sub-line. */
  async addSubLine(
    parentId: string,
    label: string,
    budget: number,
    otherLabel: string,
  ): Promise<string> {
    return (await call(
      this.db.rpc('add_sub_line', {
        p_parent: parentId,
        p_label: label,
        p_budget: toEuros(budget),
        p_other_label: otherLabel,
      }),
    )) as string;
  }

  /** Adds payments (cents, negative for a refund), dated today unless said otherwise. */
  async addPayments(
    drafts: (PaymentDraft & { label?: string | null; paidOn?: string })[],
  ): Promise<void> {
    if (drafts.length === 0) {
      return;
    }
    await call(
      this.db.from('payments').insert(
        drafts.map((d) => ({
          line_id: d.lineId,
          amount: toEuros(d.amount),
          label: d.label?.trim() || null,
          ...(d.paidOn ? { paid_on: d.paidOn } : {}),
        })),
      ),
    );
  }

  /**
   * Marks lines as paid, each with its payment (cents; none for 0), dated
   * `paidOn`. All of them or none.
   */
  async settleLines(drafts: PaymentDraft[], paidOn: string): Promise<void> {
    await call(
      this.db.rpc('settle_lines', {
        p_lines: drafts.map((d) => d.lineId),
        p_amounts: drafts.map((d) => toEuros(d.amount)),
        p_paid_on: paidOn,
      }),
    );
  }

  /** Takes back "paid": the line counts again as to pay for what is left. */
  async reopenLine(id: string): Promise<void> {
    await call(this.db.from('lines').update({ settled: false }).eq('id', id));
  }

  /** Corrects a payment. Fails when it is gone or its month got locked meanwhile. */
  async updatePayment(
    id: string,
    payment: { amount: number; label: string; paidOn: string },
  ): Promise<void> {
    await call(
      this.db
        .from('payments')
        .update({
          amount: toEuros(payment.amount),
          label: payment.label.trim() || null,
          paid_on: payment.paidOn,
        })
        .eq('id', id)
        .select('id')
        .single(),
    );
  }

  async deletePayment(id: string): Promise<void> {
    await call(this.db.from('payments').delete().eq('id', id));
  }

  async addReceipt(monthId: string, receipt: Omit<Receipt, 'id'>): Promise<void> {
    await call(
      this.db.from('receipts').insert({
        month_id: monthId,
        label: receipt.label,
        amount: toEuros(receipt.amount),
        received_on: receipt.receivedOn,
      }),
    );
  }

  async updateReceipt(id: string, receipt: Omit<Receipt, 'id'>): Promise<void> {
    await call(
      this.db
        .from('receipts')
        .update({
          label: receipt.label,
          amount: toEuros(receipt.amount),
          received_on: receipt.receivedOn,
        })
        .eq('id', id),
    );
  }

  async deleteReceipt(id: string): Promise<void> {
    await call(this.db.from('receipts').delete().eq('id', id));
  }

  async setComment(monthId: string, comment: string | null): Promise<void> {
    await call(this.db.from('months').update({ comment }).eq('id', monthId));
  }

  async setSplitMode(monthId: string, mode: SplitMode): Promise<void> {
    await call(this.db.from('months').update({ split_mode: mode }).eq('id', monthId));
  }

  /** Incomes and manual shares entered for a month. */
  async incomes(monthId: string): Promise<MonthIncome[]> {
    const rows: { user_id: string; income: number | null; manual_share: number | null }[] =
      await call(
        this.db
          .from('month_members')
          .select('user_id, income, manual_share')
          .eq('month_id', monthId),
      );
    return rows.map((r) => ({
      userId: r.user_id,
      income: r.income === null ? null : toCents(r.income),
      manualShare: r.manual_share === null ? null : Number(r.manual_share),
    }));
  }

  /** The month's share payments ("Part versée"). */
  async sharePayments(monthId: string): Promise<SharePayment[]> {
    const rows: {
      id: string;
      user_id: string;
      amount: number;
      paid_on: string;
      created_by: string | null;
      move_id: string | null;
    }[] = await call(
      this.db
        .from('share_payments')
        .select('id, user_id, amount, paid_on, created_by, move_id')
        .eq('month_id', monthId)
        .order('created_at'),
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      amount: toCents(r.amount),
      paidOn: r.paid_on,
      createdBy: r.created_by,
      moveId: r.move_id,
    }));
  }

  /** The requests made for a month (N8, N9), oldest first. */
  async requests(monthId: string): Promise<PushRequest[]> {
    const rows: { kind: RequestKind; to_user: string; day: string; requested_at: string }[] =
      await call(
        this.db
          .from('push_requests')
          .select('kind, to_user, day, requested_at')
          .eq('month_id', monthId)
          .order('requested_at'),
      );
    return rows.map((r) => ({
      kind: r.kind,
      toUser: r.to_user,
      day: r.day,
      requestedAt: r.requested_at,
    }));
  }

  /** Asks the other member for their income or share: a notification on their devices. */
  async requestReminder(monthId: string, userId: string, kind: RequestKind): Promise<void> {
    await call(
      this.db.rpc('request_reminder', { p_month_id: monthId, p_user: userId, p_kind: kind }),
    );
  }

  /** Declares a payment of a member's share. Amount in cents. */
  async addSharePayment(
    monthId: string,
    userId: string,
    amount: number,
    paidOn: string,
  ): Promise<void> {
    await call(
      this.db
        .from('share_payments')
        .insert({ month_id: monthId, user_id: userId, amount: toEuros(amount), paid_on: paidOn }),
    );
  }

  /** Cancels a share payment; one left in the treasury goes with its deposit. */
  async removeSharePayment(payment: SharePayment): Promise<void> {
    await call(
      payment.moveId
        ? this.db.from('treasury_moves').delete().eq('id', payment.moveId)
        : this.db.from('share_payments').delete().eq('id', payment.id),
    );
  }

  /** Leaves an overpaid amount (cents) in the treasury: a deposit that settles the share. */
  async keepOverpayment(
    monthId: string,
    userId: string,
    amount: number,
    label: string,
  ): Promise<void> {
    await call(
      this.db.rpc('keep_overpayment', {
        p_month_id: monthId,
        p_user_id: userId,
        p_amount: toEuros(amount),
        p_label: label,
      }),
    );
  }

  /**
   * The catch-up decided for a closed month, if any (amount in cents), and
   * whether its offer was put off.
   */
  async catchUp(monthId: string): Promise<{ amount: number | null; dismissed: boolean }> {
    const row: { catchup_amount: number | null; catchup_dismissed: boolean } = await call(
      this.db.from('months').select('catchup_amount, catchup_dismissed').eq('id', monthId).single(),
    );
    return {
      amount: row.catchup_amount === null ? null : toCents(row.catchup_amount),
      dismissed: row.catchup_dismissed,
    };
  }

  /** Catches up a negative treasury in the budget of the month after a closed one. */
  async catchUpTreasury(monthId: string, label: string): Promise<void> {
    await call(this.db.rpc('catch_up_treasury', { p_month_id: monthId, p_label: label }));
  }

  /** Puts the catch-up offer off, for both members. */
  async dismissCatchUp(monthId: string): Promise<void> {
    await call(this.db.rpc('dismiss_catchup', { p_month_id: monthId }));
  }

  /** The incomes of the latest month before this one, to offer them again. */
  async previousIncomes(key: string): Promise<{ key: string; incomes: MonthIncome[] } | null> {
    const previous: { id: string; month: string } | null = await call(
      this.db
        .from('months')
        .select('id, month')
        .lt('month', keyToDate(key))
        .order('month', { ascending: false })
        .limit(1)
        .maybeSingle(),
    );
    return previous
      ? { key: dateToKey(previous.month), incomes: await this.incomes(previous.id) }
      : null;
  }

  async setIncome(monthId: string, userId: string, income: number | null): Promise<void> {
    await call(
      this.db
        .from('month_members')
        .upsert(
          { month_id: monthId, user_id: userId, income: income === null ? null : toEuros(income) },
          { onConflict: 'month_id,user_id' },
        ),
    );
  }

  /** Sets one member's manual percentage; the others get the rest, so theirs is cleared. */
  async setManualShare(
    monthId: string,
    userId: string,
    share: number | null,
    others: string[],
  ): Promise<void> {
    await call(
      this.db
        .from('month_members')
        .upsert(
          [
            { month_id: monthId, user_id: userId, manual_share: share },
            ...others.map((other) => ({ month_id: monthId, user_id: other, manual_share: null })),
          ],
          { onConflict: 'month_id,user_id' },
        ),
    );
  }

  /** Unlocks a closed month until midnight (household creator only). */
  async unlock(monthId: string, reason: string | null): Promise<void> {
    await call(this.db.rpc('unlock_month', { p_month_id: monthId, p_reason: reason }));
  }

  async relock(monthId: string): Promise<void> {
    await call(this.db.rpc('relock_month', { p_month_id: monthId }));
  }
}
