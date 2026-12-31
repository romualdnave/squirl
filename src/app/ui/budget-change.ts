import { Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { formatCents } from '../core/money';

/** How much a budget went up (red) or down (green): "↑ 5,00 €". Nothing when it did not. */
@Component({
  selector: 'sq-budget-change',
  template: `
    @if (change()) {
      <span role="img" [class.up]="change() > 0" [attr.aria-label]="spoken()"
        >{{ change() > 0 ? '↑' : '↓' }} {{ amount() }}</span
      >
    }
  `,
  styles: `
    span {
      color: var(--pen-dark);
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .up {
      color: var(--danger);
    }
  `,
})
export class BudgetChange {
  private readonly i18n = inject(I18n);

  /** Cents: positive for a rise. */
  readonly change = input.required<number>();

  protected readonly amount = computed(() =>
    formatCents(Math.abs(this.change()), this.i18n.locale(), { currency: true }),
  );
  protected spoken(): string {
    return this.i18n.t(this.change() > 0 ? 'prepare.rise' : 'prepare.fall', {
      amount: this.amount(),
    });
  }
}
