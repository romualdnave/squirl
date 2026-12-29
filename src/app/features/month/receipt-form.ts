import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Receipt, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { parseAmount } from '../../core/money';
import { amountText, amountValidator } from '../../ui/amount';
import { FieldError } from '../../ui/field-error';

/** Adds or edits an income of the month, money received unrelated to any line. */
@Component({
  selector: 'sq-receipt-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="receipt-label">{{ 'receipt.label' | t }}</label>
      <input id="receipt-label" formControlName="label" autocomplete="off" maxlength="80" />
      <sq-field-error [control]="form.controls.label" [submitted]="submitted()" />

      <div class="pair">
        <div>
          <label for="receipt-amount">{{ 'receipt.amount' | t }}</label>
          <span class="euro">
            <input
              id="receipt-amount"
              class="amount"
              formControlName="amount"
              inputmode="decimal"
              autocomplete="off"
            />
          </span>
          <sq-field-error [control]="form.controls.amount" [submitted]="submitted()" />
        </div>
        <div>
          <label for="receipt-date">{{ 'receipt.date' | t }}</label>
          <input id="receipt-date" type="date" formControlName="receivedOn" />
          <sq-field-error [control]="form.controls.receivedOn" [submitted]="submitted()" />
        </div>
      </div>

      <div class="explain good">
        <b>{{ 'receipt.whatTitle' | t }}</b>
        <p>{{ 'receipt.whatBody' | t }}</p>
      </div>
      <div class="explain">
        <b>{{ 'receipt.refundTitle' | t }}</b>
        <p>{{ 'receipt.refundBody' | t }}</p>
      </div>

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ (receipt() ? 'line.save' : 'receipt.submit') | t }}
      </button>
      @if (receipt()) {
        <button class="btn link danger" type="button" (click)="remove()" [disabled]="busy()">
          {{ (confirming() ? 'line.confirmDelete' : 'line.delete') | t }}
        </button>
      }
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .amount {
      text-align: right;
    }
    .explain {
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px 14px;
      margin-top: 10px;
      font-size: 14px;
    }
    .explain.good {
      background: var(--pen-soft);
      border-color: transparent;
    }
    .explain p {
      margin: 2px 0 0;
      color: var(--muted);
    }
  `,
})
export class ReceiptForm implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);

  readonly monthId = input.required<string>();
  /** The income to edit, if any. */
  readonly receipt = input<Receipt | null>(null);
  /** The default date of a new income: today, or a day of the month shown. */
  readonly defaultDate = input(today());
  readonly changed = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    label: ['', [Validators.required]],
    amount: ['', [amountValidator({ required: true, min: 1, locale: this.i18n.locale })]],
    receivedOn: ['', [Validators.required]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  ngOnInit(): void {
    const receipt = this.receipt();
    this.form.patchValue(
      receipt
        ? {
            label: receipt.label,
            amount: amountText(receipt.amount, this.i18n.locale()),
            receivedOn: receipt.receivedOn,
          }
        : { receivedOn: this.defaultDate() },
    );
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const value = this.form.getRawValue();
    const draft = {
      label: value.label.trim(),
      amount: parseAmount(value.amount, this.i18n.locale())!,
      receivedOn: value.receivedOn,
    };
    const receipt = this.receipt();
    await this.run(() =>
      receipt
        ? this.months.updateReceipt(receipt.id, draft)
        : this.months.addReceipt(this.monthId(), draft),
    );
  }

  async remove(): Promise<void> {
    const receipt = this.receipt();
    if (!receipt) {
      return;
    }
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    await this.run(() => this.months.deleteReceipt(receipt.id));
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
