import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { LineView, today } from '../../budget/budget';
import { monthName } from '../../budget/month-key';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { parseAmount } from '../../core/money';
import { amountText } from '../../ui/amount';
import { DateChip } from '../../ui/date-chip';
import { MoneyPipe } from '../../ui/money.pipe';

/** What is being entered: the text of the amount, null while it is the budget, and the date. */
export interface SettleDraft {
  amount: string | null;
  paidOn: string;
}

/**
 * Pays a line that has no payment yet in one touch: for its budget, or for
 * another amount, which leaves nothing more to pay either.
 */
@Component({
  selector: 'sq-settle-form',
  imports: [TranslatePipe, MoneyPipe, DateChip],
  template: `
    <form (submit)="$event.preventDefault(); settle()" novalidate>
      <div class="head">
        <label for="settle-amount">{{ 'payment.paidAmount' | t }}</label>
        @if (cents() !== view().budget) {
          <button type="button" (click)="typed.set(null)">
            {{ 'payment.backTo' | t: { amount: (view().budget | money: 'eur') } }}
          </button>
        }
      </div>
      <div class="entry">
        <span class="euro">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
          </svg>
          <input
            #amount
            id="settle-amount"
            class="amount"
            [value]="text()"
            (input)="typed.set(amount.value)"
            (focus)="amount.select()"
            aria-describedby="settle-hint"
            inputmode="decimal"
            autocomplete="off"
          />
        </span>
        <sq-date-chip [(value)]="paidOn" />
      </div>
      <p class="hint" id="settle-hint" [class.wrong]="cents() === null">
        @if (cents() === null) {
          {{ 'error.amount' | t }}
        } @else if (left() > 0) {
          {{ 'payment.unspent' | t: { amount: (left() | money: 'eur') } }}
        } @else if (left() < 0) {
          {{ 'payment.moreThanPlanned' | t: { amount: (-left() | money: 'eur') } }}
        } @else {
          {{ 'payment.asPlanned' | t }}
        }
      </p>
      @if (!paidOn().startsWith(monthKey()) && paidOn() !== today()) {
        <p class="notice warn">{{ 'payment.outside' | t: { month: monthLabel() } }}</p>
      }
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy() || cents() === null">
        ✓
        @if (cents() === null) {
          {{ 'payment.markPaidOnly' | t }}
        } @else if (cents() === 0) {
          {{ 'payment.markPaidNothing' | t }}
        } @else {
          {{ 'payment.markPaid' | t: { amount: (cents()! | money: 'eur') } }}
        }
      </button>
      <button
        class="btn link"
        type="button"
        (click)="several.emit({ amount: typed(), paidOn: paidOn() })"
      >
        {{ 'payment.several' | t }}
      </button>
    </form>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 18px;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      min-height: 24px;
    }
    .head label {
      margin: 0;
    }
    .head button {
      min-height: 44px;
      margin: -10px 0;
      padding: 0 2px;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 14px var(--font-text);
      cursor: pointer;
    }
    .entry {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px;
      margin-top: 6px;
      --chip-height: 52px;
    }
    .entry svg {
      position: absolute;
      top: 17px;
      left: 14px;
      color: var(--pen);
      pointer-events: none;
    }
    /* In English the euro sign takes the left side of the field. */
    .entry svg:lang(en) {
      right: 14px;
      left: auto;
    }
    .amount {
      min-height: 52px;
      margin: 0;
      border: 2px solid var(--pen);
      font-size: 18px;
      font-weight: 700;
    }
    .hint {
      min-height: 20px;
      margin: 8px 2px 0;
    }
    .hint.wrong {
      color: var(--danger);
    }
    .btn.primary {
      margin-top: 8px;
    }
  `,
})
export class SettleForm implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);

  readonly view = input.required<LineView>();
  /** The month of the budget: "2026-12". */
  readonly monthKey = input.required<string>();
  /** What was being entered, when coming back to this form. */
  readonly draft = input<SettleDraft | null>(null);
  readonly changed = output<void>();
  /** Several payments are to be entered instead. */
  readonly several = output<SettleDraft>();

  /** The amount as typed; null follows the budget. */
  protected readonly typed = signal<string | null>(null);
  protected readonly paidOn = signal(today());
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly today = today;

  protected readonly text = computed(
    () => this.typed() ?? amountText(this.view().budget, this.i18n.locale()),
  );
  /** What was paid, in cents; null when it is not an amount. */
  protected readonly cents = computed(() => {
    const cents = parseAmount(this.text(), this.i18n.locale());
    return cents === null || cents < 0 ? null : cents;
  });
  protected readonly left = computed(() => this.view().budget - (this.cents() ?? 0));
  protected readonly monthLabel = computed(() =>
    monthName(this.monthKey(), this.i18n.locale(), true),
  );

  ngOnInit(): void {
    const draft = this.draft();
    if (draft) {
      this.typed.set(draft.amount);
      this.paidOn.set(draft.paidOn);
    }
  }

  protected async settle(): Promise<void> {
    const amount = this.cents();
    if (amount === null || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.settleLines([{ lineId: this.view().line.id, amount }], this.paidOn());
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
