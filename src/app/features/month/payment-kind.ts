import { Component, model } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';

/** Whether a payment is an expense or a refund. */
@Component({
  selector: 'sq-payment-kind',
  imports: [TranslatePipe],
  template: `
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
  `,
  styles: `
    :host {
      display: block;
    }
    .toggle {
      display: inline-flex;
      background: var(--line);
      border-radius: 12px;
      padding: 3px;
    }
    button {
      border: 0;
      background: none;
      border-radius: 9px;
      padding: 6px 11px;
      min-height: 38px;
      font: inherit;
      font-size: 15px;
      color: var(--muted);
      cursor: pointer;
    }
    button.on {
      background: var(--card);
      color: var(--ink);
      font-weight: 600;
    }
  `,
})
export class PaymentKind {
  readonly refund = model(false);
}
