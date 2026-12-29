import { Component, computed, inject, input, output, signal } from '@angular/core';
import { LineView, toMarkPaid, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { MoneyPipe } from '../../ui/money.pipe';
import { LineRow } from './line-row';
import { Payments } from './payments';

/** The body of a line's sheet: budget, paid, what is left, its sub-lines and comment. */
@Component({
  selector: 'sq-line-detail',
  imports: [TranslatePipe, MoneyPipe, LineRow, Payments],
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
          <span class="eyebrow">{{ 'line.left' | t }}</span>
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
        <sq-payments
          [view]="view()"
          [locked]="locked()"
          [monthKey]="monthKey()"
          (changed)="changed.emit()"
          (opened)="openPayment.emit($event)"
        />
      }

      @if (!locked()) {
        @if (markable() > 0) {
          <button class="btn primary mark" type="button" (click)="markPaid()" [disabled]="busy()">
            ✓
            {{
              (view().children.length ? 'payment.markAllPaid' : 'payment.markPaid')
                | t: { amount: (markable() | money: 'eur') }
            }}
          </button>
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        @if (!view().line.parentId) {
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
  readonly edit = output<void>();
  readonly addSub = output<void>();
  readonly openSub = output<LineView>();
  /** A payment of the line was touched: its id. */
  readonly openPayment = output<string>();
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
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.deleteLine(this.view().line.id);
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** What "Mark as paid" would pay, in cents; 0 hides it. Envelopes fill up one payment at a time. */
  protected readonly markable = computed(() => {
    const view = this.view();
    if (view.children.length === 0 && view.line.kind === 'envelope') {
      return 0;
    }
    return toMarkPaid(view).reduce((sum, p) => sum + p.amount, 0);
  });

  async markPaid(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.addPayments(
        toMarkPaid(this.view()).map((p) => ({ ...p, paidOn: today() })),
      );
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected readonly progress = computed(() => {
    const { budget, paid } = this.view();
    return budget > 0 ? Math.max(0, Math.min(100, (paid / budget) * 100)) : 0;
  });
}
