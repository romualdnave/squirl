import { Component, computed, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { LineView, Payment, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountValidator } from '../../ui/amount';
import { MoneyPipe } from '../../ui/money.pipe';

/**
 * The payments of a line without sub-lines, or of a sub-line, newest first,
 * with the quick entry of an expense or a refund.
 */
@Component({
  selector: 'sq-payments',
  imports: [ReactiveFormsModule, TranslatePipe, MoneyPipe],
  template: `
    <p class="eyebrow section-label">{{ 'payment.list' | t }}</p>
    @if (view().payments.length) {
      <ul class="card rows" data-testid="payments">
        @for (payment of view().payments; track payment.id) {
          <li class="payment" [class.refund]="payment.amount < 0">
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
              >{{ payment.amount < 0 ? '−' : '' }}{{ abs(payment.amount) | money }}</span
            >
            @if (!locked()) {
              <button
                type="button"
                class="remove"
                [attr.aria-label]="'payment.delete' | t"
                (click)="remove(payment.id)"
                [disabled]="busy()"
              >
                ×
              </button>
            }
          </li>
        }
      </ul>
    } @else {
      <p class="muted">{{ 'payment.none' | t }}</p>
    }

    @if (!locked()) {
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="toggle" role="group" [attr.aria-label]="'payment.kind' | t">
          <button
            type="button"
            [class.on]="!refund()"
            [attr.aria-pressed]="!refund()"
            (click)="refund.set(false)"
          >
            {{ 'payment.expense' | t }}
          </button>
          <button
            type="button"
            [class.on]="refund()"
            [attr.aria-pressed]="refund()"
            (click)="refund.set(true)"
          >
            {{ 'payment.refund' | t }}
          </button>
        </div>
        <div class="entry">
          <input
            formControlName="label"
            [attr.aria-label]="'payment.label' | t"
            [placeholder]="'payment.label' | t"
            autocomplete="off"
            maxlength="80"
          />
          <input
            class="amount"
            [class.minus]="refund()"
            formControlName="amount"
            [attr.aria-label]="'payment.amount' | t"
            [placeholder]="zero()"
            inputmode="decimal"
            autocomplete="off"
          />
          <button
            class="btn primary add"
            type="submit"
            [disabled]="busy()"
            [attr.aria-label]="(refund() ? 'payment.addRefund' : 'payment.add') | t"
          >
            +
          </button>
        </div>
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
      padding: 8px 4px 8px 10px;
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
    .remove {
      border: 0;
      background: none;
      color: var(--muted);
      font-size: 20px;
      width: 32px;
      height: 32px;
      cursor: pointer;
    }
    form {
      margin-top: 14px;
    }
    .toggle {
      display: inline-flex;
      background: var(--line);
      border-radius: 12px;
      padding: 3px;
      margin-bottom: 8px;
    }
    .toggle button {
      border: 0;
      background: none;
      border-radius: 9px;
      padding: 6px 14px;
      font: inherit;
      color: var(--muted);
      cursor: pointer;
    }
    .toggle button.on {
      background: var(--card);
      color: var(--ink);
      font-weight: 600;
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
      padding: 0;
      font-size: 22px;
      min-height: 48px;
    }
  `,
})
export class Payments {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);
  /** "0,00 €", as an empty amount field suggests it. */
  protected readonly zero = computed(() => formatCents(0, this.i18n.locale(), { currency: true }));
  private readonly households = inject(Households);

  readonly view = input.required<LineView>();
  readonly locked = input(false);
  readonly changed = output<void>();

  protected readonly refund = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly form = inject(NonNullableFormBuilder).group({
    label: [''],
    amount: ['', [amountValidator({ required: true, min: 1, locale: this.i18n.locale })]],
  });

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
          paidOn: today(),
        },
      ]);
      this.form.reset();
      this.refund.set(false);
    });
  }

  async remove(id: string): Promise<void> {
    await this.run(() => this.months.deletePayment(id));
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
