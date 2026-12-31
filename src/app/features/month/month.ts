import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import {
  CategoryGroup,
  Filter,
  LineView,
  Payment,
  buildLines,
  groupByCategory,
  matchesFilter,
  monthTotals,
  today,
} from '../../budget/budget';
import { addMonths, monthKey, monthOnly } from '../../budget/month-key';
import { Move, carryDate } from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { dayMonth } from '../../ui/dates';
import { MonthData, Months } from '../../budget/months';
import { shareEntry } from '../../budget/share-entry';
import { shareStatus } from '../../budget/shares';
import { SplitMember, split } from '../../budget/split';
import { Auth } from '../../core/auth';
import { Households, splitMembers } from '../../core/households';
import { ShareConfirm, ShareToMark } from '../split/share-confirm';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { errorMessage } from '../../core/errors';
import { MessageKey } from '../../core/i18n/messages';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { spotlightTarget } from '../../ui/spotlight';
import { Sheet } from '../../ui/sheet';
import { LineDetail } from './line-detail';
import { LineEntry, LineForm } from './line-form';
import { LineRow } from './line-row';
import { MonthComment } from './month-comment';
import { MonthLock } from './month-lock';
import { LineAdded } from './line-added';
import { MonthSkeleton } from './month-skeleton';
import { SplitEntry } from './split-entry';
import { PaymentDetail } from './payment-detail';
import { PaymentForm } from './payment-form';
import { ReceiptForm } from './receipt-form';
import { SettleDraft } from './settle-form';

type Panel =
  | { kind: 'new' }
  /** `draft`: the amount and date being entered when a payment was about to be added. */
  | { kind: 'detail'; lineId: string; draft?: SettleDraft }
  | { kind: 'addPayment'; lineId: string; draft: SettleDraft | null }
  /** `entry`: what was typed, and not saved, when an item was about to be added. */
  | { kind: 'edit'; lineId: string; entry?: LineEntry }
  | { kind: 'payment'; lineId: string; paymentId: string }
  | { kind: 'editPayment'; lineId: string; paymentId: string }
  /** `back`: the panel it was opened from. */
  | { kind: 'newSub'; parentId: string; back: 'detail' | 'edit'; entry?: LineEntry }
  | { kind: 'receipt'; receiptId: string | null };

/** How long the message about a new line stays, in milliseconds. */
const ADDED = 7000;

/** A month's budget: totals, filters, and the lines by category. */
@Component({
  selector: 'sq-month',
  imports: [
    TranslatePipe,
    MoneyPipe,
    Sheet,
    LineRow,
    LineDetail,
    LineForm,
    PaymentDetail,
    PaymentForm,
    ReceiptForm,
    MonthComment,
    MonthLock,
    ShareConfirm,
    MonthSkeleton,
    LineAdded,
    SplitEntry,
    LoadError,
  ],
  templateUrl: './month.html',
  styleUrl: './month.css',
})
export class Month {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);
  private readonly treasury = inject(TreasuryStore);
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly shapes = inject(ScreenShapes);
  /** On a closed month: the shares not (fully) paid, to mark paid. */
  protected readonly unpaid = signal<ShareToMark[]>([]);
  protected readonly marking = signal<ShareToMark | null>(null);

  /** Route parameter: "2026-12". */
  readonly key = input.required<string>();
  /** From a notification's link: the line or the income entry it is about. */
  readonly lineTarget = input<string>(undefined, { alias: 'line' });
  readonly receiptTarget = input<string>(undefined, { alias: 'receipt' });

  protected readonly data = signal<MonthData | null | undefined>(undefined);
  /** Why the month could not be loaded, when nothing shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** The categories folded during this visit: all are open on arrival. */
  private readonly folded = signal<ReadonlySet<string>>(new Set());
  protected readonly panel = signal<Panel | null>(null);
  /** Treasury moves dated in this month: shown, outside the budget. */
  protected readonly moves = signal<Move[]>([]);
  protected readonly movesTotal = computed(() =>
    this.moves().reduce((sum, m) => sum + (m.direction === 'in' ? m.amount : -m.amount), 0),
  );
  protected readonly carriedOn = computed(() =>
    dayMonth(carryDate(this.key()), this.i18n.locale(), true),
  );

  protected readonly monthLabel = computed(() => monthOnly(this.key(), this.i18n.locale()));
  protected readonly locked = computed(() => this.data()?.locked ?? false);
  /** Before its first day, the month is being prepared. Read again with each load. */
  protected readonly preparing = computed(() => {
    this.data();
    return this.key() > monthKey(new Date());
  });
  protected readonly views = computed(() => {
    const data = this.data();
    return data ? buildLines(data.lines, data.payments) : [];
  });
  protected readonly totals = computed(() =>
    monthTotals(this.views(), this.data()?.receipts ?? []),
  );
  /** Before its 1st: the time to build it, when lines are often added. */
  protected readonly preparing = computed(() => today() < `${this.key()}-01`);
  protected readonly members = computed(() => splitMembers(this.households.current()));
  private readonly splitOf = computed<SplitMember[]>(() =>
    this.members().map((m) => {
      const entry = this.data()?.incomes.find((i) => i.userId === m.userId);
      return {
        userId: m.userId,
        income: entry?.income ?? null,
        manualShare: entry?.manualShare ?? null,
      };
    }),
  );
  /** Where the split stands. */
  protected readonly entry = computed(() => {
    const data = this.data();
    return shareEntry({
      budget: this.totals().budget,
      mode: data?.splitMode ?? 'prorata',
      members: this.splitOf(),
      payments: data?.sharePayments ?? [],
      source: data?.source ?? 'app',
      closed: data?.closed ?? false,
    });
  });
  /** It asks for something: a banner, instead of a row among the figures. */
  protected readonly asks = computed(() =>
    ['incomplete', 'due', 'over'].includes(this.entry().state),
  );
  /** Cents left to pay by both members. */
  protected readonly left = computed(() => {
    const entry = this.entry();
    return entry.state === 'due' ? entry.amount : 0;
  });
  /** A line was just added: said at the foot of the screen for a moment. */
  protected readonly added = signal(false);
  private addedTimer: ReturnType<typeof setTimeout> | undefined;
  protected readonly progress = computed(() => {
    const { budget, paid } = this.totals();
    return budget > 0 ? Math.max(0, Math.min(100, (paid / budget) * 100)) : 0;
  });
  protected readonly groups = computed(() =>
    groupByCategory(
      this.views().filter((v) => matchesFilter(v, this.filter())),
      this.data()?.categories ?? [],
    ),
  );
  protected readonly filters: {
    id: Filter;
    label: 'month.filterAll' | 'month.filterTodo' | 'month.filterOver';
  }[] = [
    { id: 'all', label: 'month.filterAll' },
    { id: 'todo', label: 'month.filterTodo' },
    { id: 'over', label: 'month.filterOver' },
  ];
  protected readonly counts = computed(() => ({
    all: this.totals().lines,
    todo: this.totals().todo,
    over: this.totals().over,
  }));

  /** The line a panel is about, found among lines and sub-lines. */
  protected readonly current = computed<LineView | null>(() => {
    const panel = this.panel();
    const id =
      panel && 'lineId' in panel ? panel.lineId : panel?.kind === 'newSub' ? panel.parentId : null;
    if (!id) {
      return null;
    }
    for (const view of this.views()) {
      if (view.line.id === id) return view;
      const child = view.children.find((c) => c.line.id === id);
      if (child) return child;
    }
    return null;
  });
  /** The amount and date being entered, kept while a payment is being added. */
  protected readonly draft = computed<SettleDraft | null>(() => {
    const panel = this.panel();
    return panel?.kind === 'detail' || panel?.kind === 'addPayment' ? (panel.draft ?? null) : null;
  });
  /** What was typed in the form of the line before an item was about to be added. */
  protected readonly entry = computed<LineEntry | null>(() => {
    const panel = this.panel();
    return panel?.kind === 'edit' || panel?.kind === 'newSub' ? (panel.entry ?? null) : null;
  });
  protected readonly fromEdit = computed(() => {
    const panel = this.panel();
    return panel?.kind === 'newSub' && panel.back === 'edit';
  });
  protected readonly parentOfCurrent = computed(() => {
    const parentId = this.current()?.line.parentId;
    return parentId ? (this.views().find((v) => v.line.id === parentId) ?? null) : null;
  });
  /** The payment a panel is about, as last read. */
  protected readonly payment = computed<Payment | null>(() => {
    const panel = this.panel();
    return panel?.kind === 'payment' || panel?.kind === 'editPayment'
      ? (this.current()?.payments.find((p) => p.id === panel.paymentId) ?? null)
      : null;
  });
  protected readonly receipt = computed(() => {
    const panel = this.panel();
    return panel?.kind === 'receipt' && panel.receiptId
      ? (this.data()?.receipts.find((r) => r.id === panel.receiptId) ?? null)
      : null;
  });
  /** A new income is dated today when today is in this month, else on its first day. */
  protected readonly receiptDate = computed(() => {
    const date = today();
    return date.startsWith(this.key()) ? date : `${this.key()}-01`;
  });
  private readonly dateFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { day: 'numeric', month: 'short' }),
  );
  protected readonly nextPosition = computed(
    () => Math.max(-1, ...(this.data()?.lines ?? []).map((l) => l.position)) + 1,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.addedTimer));
    // The same component stays when only the month in the address changes.
    effect(() => {
      this.key();
      untracked(() => {
        this.data.set(undefined);
        this.folded.set(new Set());
        this.hideAdded();
        void this.load();
      });
    });
    reloadOnChange(() => this.load());
    // Opened from a notification: on the operation's line or income entry.
    spotlightTarget(() => {
      const data = this.data();
      const line = this.lineTarget();
      const receipt = this.receiptTarget();
      if (!data) {
        return null;
      }
      if (line) {
        const target = data.lines.find((l) => l.id === line);
        if (!target) {
          return null;
        }
        if (target.parentId) {
          untracked(() => this.expanded.update((ids) => new Set(ids).add(target.parentId!)));
        }
        // A sub-line shows in its parent's category.
        const shown = data.lines.find((l) => l.id === (target.parentId ?? line)) ?? target;
        untracked(() => {
          this.filter.set('all');
          this.setFolded(shown.categoryId, false);
        });
        return `[data-line-id="${CSS.escape(line)}"]`;
      }
      if (receipt && data.receipts.some((r) => r.id === receipt)) {
        return `[data-receipt-id="${CSS.escape(receipt)}"]`;
      }
      return null;
    });
  }

  /** Counts loads: only the latest one shows its result. */
  private loads = 0;

  protected async load(): Promise<void> {
    const load = ++this.loads;
    this.failed.set(null);
    try {
      await this.read(load);
    } catch (error) {
      if (load !== this.loads) {
        return;
      }
      // What was read earlier stays on screen.
      if (this.data()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  private async read(load: number): Promise<void> {
    const key = this.key();
    const [data, moves] = await Promise.all([
      this.months.load(key),
      this.treasury.moves(`${key}-01`, lastDay(key)),
    ]);
    if (load !== this.loads) {
      return;
    }
    this.moves.set(moves);
    this.unpaid.set(data ? this.unpaidShares(data) : []);
    this.data.set(data);
    if (data) {
      const groups = groupByCategory(this.views(), data.categories);
      this.shapes.set('month', {
        groups: groups.map((group) => group.lines.length),
        ask: this.asks(),
      });
    }
  }

  /**
   * The shares left unpaid on a closed month, whose figures the treasury
   * counts as paid. Not for imported months, whose shares count as paid.
   */
  private unpaidShares(data: MonthData): ShareToMark[] {
    if (!data.closed || data.source === 'import') {
      return [];
    }
    const members = this.members();
    const budget = monthTotals(buildLines(data.lines, data.payments), []).budget;
    const parts = split(budget, data.splitMode, this.splitOf()) ?? [];
    return parts.flatMap((part) => {
      const status = shareStatus(part.share, part.userId, data.sharePayments);
      const member = members.find((m) => m.userId === part.userId)!;
      return status.state === 'due' || status.state === 'partial'
        ? [
            {
              monthId: data.id,
              userId: part.userId,
              name: member.displayName,
              mine: part.userId === this.auth.user()?.id,
              amount: status.rest,
              rest: status.state === 'partial',
            },
          ]
        : [];
    });
  }

  protected async marked(): Promise<void> {
    this.marking.set(null);
    await this.load();
  }

  protected day(date: string): string {
    return dayMonth(date, this.i18n.locale());
  }

  protected date(date: string): string {
    return this.dateFormat().format(new Date(`${date}T12:00:00`));
  }

  /** After a change that keeps the current sheet open, such as a payment. */
  protected async refresh(): Promise<void> {
    await this.load();
  }

  /** After a change to an income or the comment: reload and close the sheet. */
  protected async reloadAndClose(): Promise<void> {
    await this.load();
    this.panel.set(null);
  }

  /** Filters always show their lines, whatever is folded. */
  protected isFolded(group: CategoryGroup): boolean {
    return this.filter() === 'all' && this.folded().has(group.category?.id ?? 'none');
  }

  protected fold(group: CategoryGroup): void {
    this.setFolded(group.category?.id ?? null, !this.isFolded(group));
  }

  private setFolded(categoryId: string | null, folded: boolean): void {
    const id = categoryId ?? 'none';
    if (this.folded().has(id) !== folded) {
      const next = new Set(this.folded());
      if (folded) {
        next.add(id);
      } else {
        next.delete(id);
      }
      this.folded.set(next);
    }
  }

  /** Its label, else "Expense" or "Refund". */
  protected paymentName(payment: Payment): string {
    return payment.label || this.i18n.t(payment.amount < 0 ? 'payment.refund' : 'payment.expense');
  }

  protected toggle(id: string): void {
    const next = new Set(this.expanded());
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    this.expanded.set(next);
  }

  private hideAdded(): void {
    clearTimeout(this.addedTimer);
    this.added.set(false);
  }

  /** After a new line: it is said here, as the split's banner may be far above. */
  protected async lineAdded(): Promise<void> {
    await this.changed();
    this.hideAdded();
    this.added.set(true);
    this.addedTimer = setTimeout(() => this.added.set(false), ADDED);
  }

  protected open(panel: Panel): void {
    this.hideAdded();
    this.panel.set(panel);
  }

  protected close(): void {
    this.panel.set(null);
  }

  /** From the form of a new item, back to where it was opened. */
  protected backFromSub(lineId: string): void {
    this.open(
      this.fromEdit()
        ? { kind: 'edit', lineId, entry: this.entry() ?? undefined }
        : { kind: 'detail', lineId },
    );
  }

  /** An item was added: back to the line, or to its form when changes there are not saved yet. */
  protected async subAdded(lineId: string): Promise<void> {
    const entry = this.entry();
    await this.load();
    this.open(entry ? { kind: 'edit', lineId, entry } : { kind: 'detail', lineId });
  }

  /** After a change: reload, then go back to the line's sheet when there is one. */
  protected async changed(): Promise<void> {
    const panel = this.panel();
    const back =
      panel?.kind === 'edit'
        ? (this.current()?.line.parentId ?? panel.lineId)
        : panel?.kind === 'payment' || panel?.kind === 'editPayment' || panel?.kind === 'addPayment'
          ? panel.lineId
          : null;
    await this.load();
    const stillThere = back && this.data()?.lines.some((l) => l.id === back);
    this.panel.set(stillThere ? { kind: 'detail', lineId: back } : null);
  }
}

/** "2026-12-31" for "2026-12". */
function lastDay(key: string): string {
  const next = new Date(`${addMonths(key, 1)}-01T12:00:00`);
  next.setDate(0);
  return `${key}-${String(next.getDate()).padStart(2, '0')}`;
}
