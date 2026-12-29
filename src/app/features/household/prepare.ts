import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Line } from '../../budget/budget';
import { monthName } from '../../budget/month-key';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { parseAmount } from '../../core/money';
import { amountText } from '../../ui/amount';
import { LoadError } from '../../ui/load-error';
import { Skeleton } from '../../ui/skeleton';

/** A copied line that carries a comment, with the budget it will start with. */
interface Commented {
  line: Line;
  parent: Line | null;
  /** Editable when the line has no sub-lines. */
  budget: string | null;
}

/**
 * Prepares a month from the one before it. The comments of the month that
 * ends are shown first, so that budgets can be adjusted before confirming.
 */
@Component({
  selector: 'sq-prepare',
  imports: [TranslatePipe, Skeleton, LoadError],
  template: `
    <p class="muted">{{ 'prepare.intro' | t: { month: fromName() } }}</p>

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (loaded()) {
      @if (monthComment(); as comment) {
        <div class="comment" data-testid="previous-month-comment">
          <span class="eyebrow">{{ 'month.comment' | t }}</span>
          <p>{{ comment }}</p>
        </div>
      }
      @if (commented().length) {
        <p class="eyebrow section-label">{{ 'prepare.comments' | t: { month: fromName() } }}</p>
        <ul class="card rows">
          @for (item of commented(); track item.line.id; let i = $index) {
            <li class="item" [attr.data-line]="item.line.label">
              <div>
                <b>
                  @if (item.parent) {
                    {{ item.parent.label }} ›
                  }
                  {{ item.line.label }}
                </b>
                <i>{{ item.line.comment }}</i>
              </div>
              @if (item.budget !== null) {
                <span class="euro">
                  <input
                    class="amount"
                    inputmode="decimal"
                    autocomplete="off"
                    [attr.aria-label]="'prepare.budgetOf' | t: { line: item.line.label }"
                    [value]="item.budget"
                    (input)="setBudget(i, $any($event.target).value)"
                  />
                </span>
              }
            </li>
          }
        </ul>
      } @else if (!monthComment()) {
        <p class="muted">{{ 'prepare.noComments' | t: { month: fromName() } }}</p>
      }
    } @else {
      <sq-skeleton>
        <div class="card rows">
          @for (width of [148, 112]; track width) {
            <div class="item">
              <span>
                <i class="sk" style="height: 13px; margin: 5px 0 6px" [style.width.px]="width"></i>
                <i class="sk" style="width: 170px; height: 11px; margin: 7px 0 6px"></i>
              </span>
              <i class="sk" style="width: 126px; height: 48px; border-radius: 12px"></i>
            </div>
          }
        </div>
      </sq-skeleton>
    }

    @if (error(); as error) {
      <p class="form-error" role="alert">{{ error | t }}</p>
    }
    <button class="btn primary" type="button" (click)="confirm()" [disabled]="busy() || !loaded()">
      {{ 'prepare.confirm' | t: { month: toName() } }}
    </button>
  `,
  styles: `
    :host {
      display: block;
    }
    .comment {
      background: var(--warn-soft);
      border-radius: 14px;
      padding: 10px 14px;
      margin-top: 12px;
    }
    .comment .eyebrow {
      color: var(--warn);
    }
    .comment p {
      margin: 2px 0 0;
    }
    .item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
    }
    .item b {
      display: block;
      font-weight: 600;
    }
    .item i {
      color: var(--muted);
      font-size: 14px;
    }
    .item .euro {
      width: 126px;
      flex: none;
    }
    .item input {
      margin: 0;
    }
  `,
})
export class Prepare implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);

  /** The month to prepare. */
  readonly key = input.required<string>();
  /** The month it is prepared from: the latest one before it. */
  readonly from = input.required<string>();
  readonly prepared = output<void>();

  protected readonly loaded = signal(false);
  /** Why the month before could not be read. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly commented = signal<Commented[]>([]);
  protected readonly monthComment = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly fromName = computed(() => monthName(this.from(), this.i18n.locale(), true));
  protected readonly toName = computed(() => monthName(this.key(), this.i18n.locale(), true));

  /** Budgets as loaded, to change only the lines that were edited. */
  private original: (string | null)[] = [];

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(null);
    try {
      const data = await this.months.load(this.from());
      if (data) {
        const byId = new Map(data.lines.map((l) => [l.id, l]));
        const copied = (line: Line) =>
          line.parentId ? !!byId.get(line.parentId)?.recurring : line.recurring;
        const hasChildren = (line: Line) => data.lines.some((l) => l.parentId === line.id);
        const items = data.lines
          .filter((line) => line.comment && copied(line))
          .map((line) => ({
            line,
            parent: line.parentId ? (byId.get(line.parentId) ?? null) : null,
            budget: hasChildren(line) ? null : amountText(line.budget, this.i18n.locale()),
          }))
          .sort(
            (a, b) =>
              (a.parent?.position ?? a.line.position) - (b.parent?.position ?? b.line.position) ||
              (a.parent ? a.line.position : -1) - (b.parent ? b.line.position : -1),
          );
        this.commented.set(items);
        this.original = items.map((i) => i.budget);
        this.monthComment.set(data.comment);
      }
      this.loaded.set(true);
    } catch (error) {
      this.failed.set(errorMessage(error));
    }
  }

  protected setBudget(index: number, value: string): void {
    this.commented.update((items) =>
      items.map((item, i) => (i === index ? { ...item, budget: value } : item)),
    );
  }

  async confirm(): Promise<void> {
    const changes = this.commented().filter(
      (item, i) => item.budget !== null && item.budget !== this.original[i],
    );
    const budgets = changes.map((item) => parseAmount(item.budget!, this.i18n.locale()));
    if (budgets.some((b) => b === null || b < 0)) {
      this.error.set('error.amount');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.prepare(this.key());
      if (changes.length) {
        const data = await this.months.load(this.key());
        const lines = data?.lines ?? [];
        const labelOf = (id: string | null) => lines.find((l) => l.id === id)?.label ?? null;
        await Promise.all(
          changes.map((item, i) => {
            const copy = lines.find(
              (l) =>
                l.label === item.line.label && labelOf(l.parentId) === (item.parent?.label ?? null),
            );
            return copy
              ? this.months.updateLine(copy.id, { budget: budgets[i]! })
              : Promise.resolve();
          }),
        );
      }
      this.prepared.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
