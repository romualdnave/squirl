import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Payment } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { dayMonth } from '../../ui/dates';
import { MoneyPipe } from '../../ui/money.pipe';

/** The body of a payment's sheet: what it is, with the way to change or delete it. */
@Component({
  selector: 'sq-payment-detail',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    <p class="sum" [class.refund]="payment().amount < 0" data-testid="payment-amount">
      {{ payment().amount < 0 ? '−' : '' }}{{ abs(payment().amount) | money: 'eur' }}
    </p>
    <dl class="card">
      <div>
        <dt>{{ 'line.kind' | t }}</dt>
        <dd>{{ (payment().amount < 0 ? 'payment.refund' : 'payment.expense') | t }}</dd>
      </div>
      <div>
        <dt>{{ 'payment.dateShort' | t }}</dt>
        <dd data-testid="payment-day">{{ date() }}</dd>
      </div>
      @if (author(); as author) {
        <div>
          <dt>{{ 'payment.byShort' | t }}</dt>
          <dd>{{ author }}</dd>
        </div>
      }
    </dl>
    @if (locked()) {
      <p class="muted">{{ 'payment.locked' | t }}</p>
    } @else {
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn secondary" type="button" (click)="edit.emit()">
        {{ 'payment.edit' | t }}
      </button>
      <button class="btn link danger" type="button" (click)="remove()" [disabled]="busy()">
        {{ (confirming() ? 'line.confirmDelete' : 'line.delete') | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .sum {
      margin: 10px 0 14px;
      font: 800 40px/1.1 var(--font-title);
      letter-spacing: -0.02em;
    }
    .sum.refund {
      color: var(--pen);
    }
    dl {
      margin: 0;
      padding: 0 14px;
    }
    dl div {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      padding: 12px 0;
    }
    dl div + div {
      border-top: 1px solid var(--line-soft);
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0;
      font-weight: 600;
      text-align: right;
    }
  `,
})
export class PaymentDetail {
  private readonly months = inject(Months);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);

  readonly payment = input.required<Payment>();
  readonly locked = input(false);
  readonly edit = output<void>();
  /** The payment was deleted. */
  readonly removed = output<void>();

  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly abs = Math.abs;
  /** "13 décembre 2026". */
  protected readonly date = computed(() => {
    const paidOn = this.payment().paidOn;
    return `${dayMonth(paidOn, this.i18n.locale(), true)} ${paidOn.slice(0, 4)}`;
  });
  protected readonly author = computed(
    () =>
      this.households.current()?.members.find((m) => m.userId === this.payment().createdBy)
        ?.displayName,
  );

  async remove(): Promise<void> {
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.deletePayment(this.payment().id);
      this.removed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
