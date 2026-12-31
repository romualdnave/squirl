import { Component, computed, inject, input, output, signal } from '@angular/core';
import { LineView, toMarkAllPaid, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { MoneyPipe } from '../../ui/money.pipe';
import { StatusPill } from '../../ui/status-pill';
import { LineRow } from './line-row';
import { Payments } from './payments';
import { SettleDraft, SettleForm } from './settle-form';

/** The body of a line's sheet: budget, paid, what is left, its sub-lines and comment. */
@Component({
  selector: 'sq-line-detail',
  imports: [TranslatePipe, MoneyPipe, LineRow, Payments, SettleForm, StatusPill],
  template: `
    <div class="stats">
      <div class="stat">
        <span class="eyebrow">{{ 'month.budget' | t }}</span>
        <b data-testid="line-budget">{{ view().budget | money }}</b>
      </div>
      <div class="stat">
        <span class="eyebrow">{{ 'month.paid' | t }}</span>
        <b data-testid="line-paid">{{ view().paid | money }}</b>
      </div>
      @if (view().delta < 0) {
        <div class="stat bad">
          <span class="eyebrow">{{ 'line.overrun' | t }}</span>
          <b>+{{ -view().delta | money }}</b>
        </div>
      } @else {
        <div class="stat good">
          <span class="eyebrow">{{
            (view().status === 'paid' && view().delta > 0 ? 'line.unspent' : 'line.left') | t
          }}</span>
          <b data-testid="line-left">{{ view().delta | money }}</b>
        </div>
      }
    </div>
    @if (view().line.kind === 'envelope' && view().budget > 0) {
      <div class="bar"><i [style.width.%]="progress()"></i></div>
    }

    @if (view().line.comment) {
      <div class="comment">
        <span class="eyebrow">{{ 'line.comment' | t }}</span>
        <p>{{ view().line.comment }}</p>
      </div>
    }

    @if (view().children.length) {
      <p class="eyebrow section-label">{{ 'line.subLines' | t }}</p>
      <ul class="card rows">
        @for (child of view().children; track child.line.id) {
          <li><sq-line-row [view]="child" [sub]="true" (open)="openSub.emit(child)" /></li>
        }
      </ul>
    }

    @if (view().line.kind === 'catchup') {
      <p class="explain" data-testid="catchup-explain">{{ 'line.catchupBody' | t }}</p>
      @if (!locked()) {
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn link danger" type="button" (click)="removeCatchup()" [disabled]="busy()">
          {{ (confirming() ? 'line.confirmDelete' : 'line.catchupDelete') | t }}
        </button>
      }
    } @else {
      @if (view().children.length === 0) {
        @if (paid()) {
          <div class="settled" data-testid="line-settled">
            <sq-status status="paid" />
            @if (view().delta > 0 && !locked()) {
              <button type="button" (click)="reopen()" [disabled]="busy()">
                {{ 'line.reopen' | t }}
              </button>
            }
          </div>
        }
        @if (unpaid()) {
          <sq-settle-form
            [view]="view()"
            [monthKey]="monthKey()"
            [draft]="draft()"
            (changed)="changed.emit()"
            (several)="addPayment.emit($event)"
          />
        } @else {
          <sq-payments
            [view]="view()"
            [locked]="locked()"
            [entry]="envelope()"
            [monthKey]="monthKey()"
            (changed)="changed.emit()"
            (opened)="openPayment.emit($event)"
          />
        }
      }

      @if (!locked()) {
        @if (view().children.length) {
          @if (markable() > 0) {
            <button
              class="btn primary mark"
              type="button"
              (click)="markAllPaid()"
              [disabled]="busy()"
            >
              ✓ {{ 'payment.markAllPaid' | t: { amount: (markable() | money: 'eur') } }}
            </button>
          }
        } @else if (!envelope() && !unpaid()) {
          <button class="btn link" type="button" (click)="addPayment.emit(null)">
            + {{ 'payment.new' | t }}
          </button>
          @if (view().status === 'todo' || view().status === 'partial') {
            <button class="btn primary mark" type="button" (click)="markPaid()" [disabled]="busy()">
              ✓ {{ 'payment.markPaidOnly' | t }}
            </button>
            <p class="hint unspent">
              {{ 'payment.unspent' | t: { amount: (view().delta | money: 'eur') } }}
            </p>
          }
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        @if (view().children.length) {
          <button class="btn link" type="button" (click)="addSub.emit()">
            + {{ 'line.addSubLine' | t }}
          </button>
        }
        <button class="btn secondary" type="button" (click)="edit.emit()">
          {{ (view().line.parentId ? 'line.editSubLine' : 'line.edit') | t }}
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-top: 8px;
    }
    .stat {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
    }
    .stat b {
      font-size: 18px;
      font-variant-numeric: tabular-nums;
    }
    .stat.good {
      background: var(--pen-soft);
      border-color: transparent;
      color: var(--pen-dark);
    }
    .stat.bad {
      background: var(--danger-soft);
      border-color: transparent;
      color: var(--danger);
    }
    .comment {
      margin-top: 14px;
      background: var(--warn-soft);
      border-radius: 14px;
      padding: 10px 14px;
    }
    .comment .eyebrow {
      color: var(--warn);
    }
    .comment p {
      margin: 2px 0 0;
    }
    .mark {
      width: 100%;
      margin-top: 16px;
    }
    .unspent {
      text-align: center;
    }
    .settled {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 48px;
      margin-top: 14px;
      padding: 4px 4px 4px 6px;
      border-radius: 12px;
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .settled button {
      min-height: 44px;
      padding: 0 12px;
      border: 0;
      background: none;
      color: inherit;
      font: 600 14px var(--font-text);
      text-decoration: underline;
      cursor: pointer;
    }
    .explain {
      margin-top: 14px;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px 14px;
      font-size: 14px;
      color: var(--muted);
    }
  `,
})
export class LineDetail {
  readonly view = input.required<LineView>();
  readonly locked = input(false);
  /** The month of the budget: "2026-12". */
  readonly monthKey = input.required<string>();
  /** What was being entered before a payment was about to be added. */
  readonly draft = input<SettleDraft | null>(null);
  readonly edit = output<void>();
  readonly addSub = output<void>();
  readonly openSub = output<LineView>();
  /** A payment of the line was touched: its id. */
  readonly openPayment = output<string>();
  /** A payment is to be added on its own view, with what was being entered here. */
  readonly addPayment = output<SettleDraft | null>();
  readonly changed = output<void>();

  private readonly months = inject(Months);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly confirming = signal(false);

  /** Deletes a catch-up line (while its month is open): the offer comes back. */
  async removeCatchup(): Promise<void> {
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    await this.run(() => this.months.deleteLine(this.view().line.id));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly envelope = computed(() => this.view().line.kind === 'envelope');
  /** A single line, not an envelope, declared paid or paid in full. */
  protected readonly paid = computed(() => !this.envelope() && this.view().status === 'paid');
  /** Nothing entered yet on such a line: it is paid in one touch. */
  protected readonly unpaid = computed(
    () =>
      !this.locked() &&
      !this.envelope() &&
      this.view().status === 'todo' &&
      this.view().payments.length === 0,
  );

  /** What "Mark all as paid" would pay, in cents; 0 hides it. */
  protected readonly markable = computed(() =>
    toMarkAllPaid(this.view()).reduce((sum, p) => sum + p.amount, 0),
  );

  protected markAllPaid(): Promise<void> {
    return this.run(() => this.months.settleLines(toMarkAllPaid(this.view()), today()));
  }

  /** Nothing more is expected on a line that already has payments: none is added. */
  protected markPaid(): Promise<void> {
    return this.run(() =>
      this.months.settleLines([{ lineId: this.view().line.id, amount: 0 }], today()),
    );
  }

  protected reopen(): Promise<void> {
    return this.run(() => this.months.reopenLine(this.view().line.id));
  }

  protected readonly progress = computed(() => {
    const { budget, paid } = this.view();
    return budget > 0 ? Math.max(0, Math.min(100, (paid / budget) * 100)) : 0;
  });
}
