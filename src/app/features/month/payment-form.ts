import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Payment, today } from '../../budget/budget';
import { monthName } from '../../budget/month-key';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { parseAmount } from '../../core/money';
import { amountText, amountValidator } from '../../ui/amount';
import { FieldError } from '../../ui/field-error';
import { PaymentKind } from './payment-kind';

/** Adds a payment to a line, or corrects one: expense or refund, label, amount and date. */
@Component({
  selector: 'sq-payment-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError, PaymentKind],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <sq-payment-kind [(refund)]="refund" />

      <label for="payment-label">{{ 'payment.label' | t }}</label>
      <input id="payment-label" formControlName="label" autocomplete="off" maxlength="80" />

      <div class="pair">
        <div>
          <label for="payment-amount">{{ 'payment.amount' | t }}</label>
          <span class="euro">
            <input
              id="payment-amount"
              class="amount"
              formControlName="amount"
              inputmode="decimal"
              autocomplete="off"
            />
          </span>
          <sq-field-error [control]="form.controls.amount" [submitted]="submitted()" />
        </div>
        <div>
          <label for="payment-date">{{ 'payment.dateShort' | t }}</label>
          <input id="payment-date" type="date" formControlName="paidOn" />
          <sq-field-error [control]="form.controls.paidOn" [submitted]="submitted()" />
        </div>
      </div>
      @if (outside()) {
        <p class="notice warn">{{ 'payment.outside' | t: { month: monthLabel() } }}</p>
      }

      @if (!payment() && refund()) {
        <p class="hint">{{ 'payment.refundHint' | t }}</p>
      }

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ (payment() ? 'line.save' : refund() ? 'payment.addRefund' : 'payment.add') | t }}
      </button>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    sq-payment-kind {
      margin-top: 10px;
    }
    .pair {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 10px;
    }
    .pair label {
      display: block;
    }
    .amount {
      text-align: right;
    }
  `,
})
export class PaymentForm implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);

  readonly lineId = input.required<string>();
  /** The payment to correct; none to add one. */
  readonly payment = input<Payment | null>(null);
  /** The month of the budget: "2026-12". */
  readonly monthKey = input.required<string>();
  readonly changed = output<void>();

  protected readonly refund = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    label: [''],
    amount: ['', [amountValidator({ required: true, min: 1, locale: this.i18n.locale })]],
    paidOn: [today(), [Validators.required]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  private readonly paidOn = toSignal(this.form.controls.paidOn.valueChanges, {
    initialValue: today(),
  });
  /** A date outside the month of the budget: accepted, with a reminder. */
  protected readonly outside = computed(
    () => !!this.paidOn() && !this.paidOn().startsWith(this.monthKey()),
  );
  protected readonly monthLabel = computed(() =>
    monthName(this.monthKey(), this.i18n.locale(), true),
  );

  ngOnInit(): void {
    const payment = this.payment();
    if (!payment) {
      return;
    }
    this.refund.set(payment.amount < 0);
    this.form.setValue({
      label: payment.label ?? '',
      amount: amountText(Math.abs(payment.amount), this.i18n.locale()),
      paidOn: payment.paidOn,
    });
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const { label, amount, paidOn } = this.form.getRawValue();
    const cents = parseAmount(amount, this.i18n.locale())!;
    this.busy.set(true);
    this.error.set(null);
    try {
      const values = { amount: this.refund() ? -cents : cents, label, paidOn };
      const payment = this.payment();
      if (payment) {
        await this.months.updatePayment(payment.id, values);
      } else {
        await this.months.addPayments([{ lineId: this.lineId(), ...values }]);
      }
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
