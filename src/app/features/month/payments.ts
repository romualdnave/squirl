import { Component, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { LineView, Payment, today } from '../../budget/budget';
import { monthName } from '../../budget/month-key';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountValidator } from '../../ui/amount';
import { dayMonth } from '../../ui/dates';
import { MoneyPipe } from '../../ui/money.pipe';
import { PaymentKind } from './payment-kind';

/**
 * The payments of a line without sub-lines, or of a sub-line, newest first,
 * with the quick entry of an expense or a refund.
 */
@Component({
  selector: 'sq-payments',
  imports: [ReactiveFormsModule, TranslatePipe, MoneyPipe, PaymentKind],
  template: `
    <p class="eyebrow section-label">{{ 'payment.list' | t }}</p>
    @if (view().payments.length) {
      <ul class="card rows" data-testid="payments">
        @for (payment of view().payments; track payment.id) {
          <li [class.refund]="payment.amount < 0">
            <button type="button" class="payment" (click)="opened.emit(payment.id)">
              <span class="date">
                <b>{{ day(payment.paidOn) }}</b>
                <small>{{ month(payment.paidOn) }}</small>
              </span>
              <span class="what">
                {{
                  payment.label || ((payment.amount < 0 ? 'payment.refund' : 'payment.expense') | t)
                }}
                @if (note(payment); as note) {
                  <small>{{ note }}</small>
                }
              </span>
              <span class="num"
                >{{ payment.amount < 0 ? '−' : '' }}{{ abs(payment.amount) | money: 'eur' }}</span
              >
              <svg
                class="chevron"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          </li>
        }
      </ul>
    } @else {
      <p class="muted">{{ 'payment.none' | t }}</p>
    }

    @if (!locked()) {
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="top">
          <sq-payment-kind [(refund)]="refund" />
          <label class="date-chip" [class.other]="paidOn() !== today()">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="5" width="18" height="16" rx="3" />
              <path d="M3 10h18M8 3v4M16 3v4" />
            </svg>
            <span data-testid="payment-date">{{ dayMonth(paidOn(), locale()) }}</span>
            <input
              #date
              type="date"
              formControlName="paidOn"
              [attr.aria-label]="'payment.date' | t"
              (click)="openPicker(date)"
            />
          </label>
        </div>
        <div class="entry">
          <input
            formControlName="label"
            [attr.aria-label]="'payment.label' | t"
            [placeholder]="'payment.label' | t"
            autocomplete="off"
            maxlength="80"
          />
          <span class="euro">
            <input
              class="amount"
              [class.minus]="refund()"
              formControlName="amount"
              [attr.aria-label]="'payment.amount' | t"
              [placeholder]="zero()"
              inputmode="decimal"
              autocomplete="off"
          /></span>
          <button
            class="btn primary add"
            type="submit"
            [disabled]="busy()"
            [attr.aria-label]="(refund() ? 'payment.addRefund' : 'payment.add') | t"
          >
            +
          </button>
        </div>
        @if (outside()) {
          <p class="notice warn">{{ 'payment.outside' | t: { month: monthLabel() } }}</p>
        }
        @if (refund()) {
          <p class="hint">{{ 'payment.refundHint' | t }}</p>
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
      </form>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .payment {
      display: grid;
      grid-template-columns: 40px 1fr auto auto;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 56px;
      padding: 8px 12px 8px 10px;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .date {
      display: flex;
      flex-direction: column;
      align-items: center;
      line-height: 1.1;
    }
    .date small {
      font-size: 11px;
      text-transform: uppercase;
      color: var(--muted);
    }
    .what small {
      display: block;
      color: var(--muted);
      font-size: 12px;
    }
    .refund .what small {
      color: var(--pen);
    }
    .refund .num {
      color: var(--pen);
    }
    .chevron {
      color: var(--muted);
    }
    form {
      margin-top: 14px;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }
    .date-chip {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      margin: 0;
      padding: 6px 11px;
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      background: var(--card);
      font-size: 15px;
      white-space: nowrap;
    }
    .date-chip.other {
      border-color: var(--pen);
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .date-chip:focus-within {
      outline: 2px solid var(--pen);
      outline-offset: 1px;
    }
    /* The browser's own date field covers the chip, unseen: a touch opens its picker. */
    .date-chip input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
      padding: 0;
      opacity: 0;
      cursor: pointer;
    }
    .entry {
      display: grid;
      grid-template-columns: 1fr 120px 48px;
      gap: 8px;
    }
    .entry input {
      margin: 0;
    }
    .amount {
      text-align: right;
    }
    .amount.minus {
      color: var(--pen);
    }
    .add {
      margin: 0;
      padding: 0;
      font-size: 22px;
      min-height: 48px;
    }
  `,
})
export class Payments {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);
  /** "0,00", as an empty amount field suggests it. */
  protected readonly zero = computed(() => formatCents(0, this.i18n.locale()));
  private readonly households = inject(Households);

  readonly view = input.required<LineView>();
  readonly locked = input(false);
  /** The month of the budget: "2026-12". */
  readonly monthKey = input.required<string>();
  readonly changed = output<void>();
  /** A payment was touched, to be shown on its own: its id. */
  readonly opened = output<string>();

  protected readonly refund = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    label: [''],
    amount: ['', [amountValidator({ required: true, min: 1, locale: this.i18n.locale })]],
    paidOn: [today()],
  });
  private readonly pickedOn = toSignal(this.form.controls.paidOn.valueChanges, {
    initialValue: today(),
  });
  /** The date of the payment to add; a cleared field means today. */
  protected readonly paidOn = computed(() => this.pickedOn() || today());
  /** A date picked outside the month of the budget: accepted, with a reminder. */
  protected readonly outside = computed(
    () => this.paidOn() !== today() && !this.paidOn().startsWith(this.monthKey()),
  );
  protected readonly monthLabel = computed(() =>
    monthName(this.monthKey(), this.i18n.locale(), true),
  );
  protected readonly today = today;
  protected readonly dayMonth = dayMonth;
  protected readonly locale = this.i18n.locale;

  private readonly dayFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { day: 'numeric' }),
  );
  private readonly monthFormat = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { month: 'short' }),
  );

  protected readonly abs = Math.abs;

  /** "Refund · Entered by Sam": what the label line does not say already. */
  protected note(payment: Payment): string {
    const parts: string[] = [];
    if (payment.amount < 0 && payment.label) {
      parts.push(this.i18n.t('payment.refund'));
    }
    const name = this.households
      .current()
      ?.members.find((m) => m.userId === payment.createdBy)?.displayName;
    if (name) {
      parts.push(this.i18n.t('payment.by', { name }));
    }
    return parts.join(' · ');
  }

  protected day(date: string): string {
    return this.dayFormat().format(new Date(`${date}T12:00:00`));
  }

  protected month(date: string): string {
    return this.monthFormat()
      .format(new Date(`${date}T12:00:00`))
      .replace('.', '');
  }

  /** On a computer, a click on a date field only opens its picker on the icon, hidden here. */
  protected openPicker(field: HTMLInputElement): void {
    try {
      field.showPicker?.();
    } catch {
      // The field stays usable from the keyboard.
    }
  }

  async submit(): Promise<void> {
    if (this.busy()) {
      return;
    }
    if (this.form.invalid) {
      this.error.set('error.amount');
      return;
    }
    const { label, amount } = this.form.getRawValue();
    const cents = parseAmount(amount, this.i18n.locale())!;
    await this.run(async () => {
      await this.months.addPayments([
        {
          lineId: this.view().line.id,
          amount: this.refund() ? -cents : cents,
          label,
          paidOn: this.paidOn(),
        },
      ]);
      this.form.reset({ paidOn: today() });
      this.refund.set(false);
    });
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
}
