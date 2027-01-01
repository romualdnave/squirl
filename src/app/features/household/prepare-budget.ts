import { Component, computed, inject, input, output } from '@angular/core';
import { Carried } from '../../budget/prepare';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { parseAmount } from '../../core/money';
import { BudgetChange } from '../../ui/budget-change';
import { MoneyPipe } from '../../ui/money.pipe';

/** One line to check while preparing a month: its comment, what changes, and its budget. */
@Component({
  selector: 'sq-prepare-budget',
  imports: [TranslatePipe, MoneyPipe, BudgetChange],
  template: `
    <div class="what">
      <b>
        @if (item().parent && !nested()) {
          {{ item().parent!.label }} ›
        }
        {{ item().line.label }}
      </b>
      @if (item().line.comment; as comment) {
        <i>{{ comment }}</i>
      }
      @if (change()) {
        <span class="change">
          <sq-budget-change [change]="change()" />
          · {{ month() }} {{ item().line.budget | money }}
        </span>
      }
      <ng-content />
    </div>
    @if (value() !== null) {
      <span class="euro">
        <input
          class="amount"
          inputmode="decimal"
          autocomplete="off"
          [attr.aria-label]="'prepare.budgetOf' | t: { line: item().line.label }"
          [attr.aria-invalid]="invalid() || null"
          [value]="value()"
          (input)="valueChange.emit($any($event.target).value)"
        />
      </span>
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
    }
    .what {
      flex: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    b {
      display: block;
      font-weight: 600;
    }
    i {
      display: block;
      color: var(--muted);
      font-size: 14px;
    }
    .change {
      display: block;
      color: var(--muted);
      font-size: 13px;
    }
    .euro {
      width: 126px;
      flex: none;
    }
    input {
      margin: 0;
    }
    input[aria-invalid] {
      border-color: var(--danger);
    }
  `,
})
export class PrepareBudget {
  private readonly i18n = inject(I18n);

  readonly item = input.required<Carried>();
  /** What the field holds; null when the line's sub-lines hold its budget. */
  readonly value = input.required<string | null>();
  /** The month before, in short: "déc.". */
  readonly month = input.required<string>();
  /** Already under its parent's name. */
  readonly nested = input(false);
  /** The amount was refused. */
  readonly invalid = input(false);
  readonly valueChange = output<string>();

  protected readonly change = computed(() => {
    const value = this.value();
    const cents = value === null ? null : parseAmount(value, this.i18n.locale());
    return cents === null || cents < 0 ? 0 : cents - this.item().line.budget;
  });
}
