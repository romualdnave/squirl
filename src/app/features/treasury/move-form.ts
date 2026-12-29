import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { today } from '../../budget/budget';
import { Direction, Move } from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountText, amountValidator } from '../../ui/amount';
import { FieldError } from '../../ui/field-error';
import { MoneyPipe } from '../../ui/money.pipe';

/** A withdrawal from the treasury or a deposit into it: which one, label, amount, date. */
@Component({
  selector: 'sq-move-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError, MoneyPipe],
  template: `
    <p class="muted balance">
      {{ 'treasury.balanceNow' | t: { amount: (balance() | money: 'eur') } }}
    </p>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <div class="kinds" role="radiogroup" [attr.aria-label]="'treasury.kind' | t">
        @for (kind of kinds; track kind.direction) {
          <label class="kind" [class.on]="chosen() === kind.direction">
            <input type="radio" formControlName="direction" [value]="kind.direction" />
            <b>{{ kind.name | t }}</b>
            <span>{{ kind.hint | t }}</span>
          </label>
        }
      </div>

      <label for="move-label">{{ 'treasury.label' | t }}</label>
      <input id="move-label" formControlName="label" autocomplete="off" maxlength="80" />
      <sq-field-error [control]="form.controls.label" [submitted]="submitted()" />

      <div class="pair">
        <div>
          <label for="move-amount">{{ 'treasury.amount' | t }}</label>
          <span class="euro">
            <input
              id="move-amount"
              class="amount"
              formControlName="amount"
              inputmode="decimal"
              autocomplete="off"
            />
          </span>
          <sq-field-error [control]="form.controls.amount" [submitted]="submitted()" />
        </div>
        <div>
          <label for="move-date">{{ 'treasury.date' | t }}</label>
          <input id="move-date" type="date" formControlName="occurredOn" />
          <sq-field-error [control]="form.controls.occurredOn" [submitted]="submitted()" />
        </div>
      </div>
      <p class="hint">{{ 'treasury.hint' | t }}</p>

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        @if (move()) {
          {{ 'line.save' | t }}
        } @else {
          {{
            (chosen() === 'out' ? 'treasury.withdraw' : 'treasury.depositAction')
              | t: { amount: typed() }
          }}
        }
      </button>
      @if (move()) {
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
    .kinds {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin-top: 4px;
    }
    .kind {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      background: var(--card);
      cursor: pointer;
    }
    .kind input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .kind b {
      font-size: 15px;
    }
    .kind span {
      font-weight: 400;
      font-size: 13px;
      color: var(--muted);
    }
    .kind.on {
      border-color: var(--pen);
      box-shadow: inset 0 0 0 1px var(--pen);
    }
    .kind.on b {
      color: var(--pen-dark);
    }
    .kind:has(input:focus-visible) {
      outline: 2px solid var(--pen);
    }
    .balance {
      margin: 0 0 8px;
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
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
export class MoveForm implements OnInit {
  private readonly store = inject(TreasuryStore);
  private readonly i18n = inject(I18n);

  readonly householdId = input.required<string>();
  /** What a new move is at first: it can be changed in the form. */
  readonly direction = input<Direction>('out');
  /** The move to edit, if any. */
  readonly move = input<Move | null>(null);
  /** The current balance, in cents. */
  readonly balance = input(0);
  /** Months that are locked ("2026-11"): a move cannot be dated in one. */
  readonly lockedKeys = input<string[]>([]);
  /** A new move prefilled, such as the deposit that brings the treasury back to 0. */
  readonly prefill = input<{ label: string; amount: number } | null>(null);
  readonly changed = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    direction: ['out' as Direction],
    label: ['', [Validators.required]],
    amount: ['', [amountValidator({ required: true, min: 1, locale: this.i18n.locale })]],
    occurredOn: [today(), [Validators.required]],
  });
  protected readonly kinds = [
    { direction: 'out', name: 'treasury.withdrawal', hint: 'treasury.withdrawalHint' },
    { direction: 'in', name: 'treasury.deposit', hint: 'treasury.depositHint' },
  ] as const;
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected readonly chosen = toSignal(this.form.controls.direction.valueChanges, {
    initialValue: 'out' as Direction,
  });
  private readonly amountValue = toSignal(this.form.controls.amount.valueChanges, {
    initialValue: '',
  });
  /** "300,00 €" in the button, as soon as the amount is valid. */
  protected readonly typed = computed(() => {
    const cents = parseAmount(this.amountValue() ?? '', this.i18n.locale());
    return cents && cents > 0 ? formatCents(cents, this.i18n.locale(), { currency: true }) : '';
  });

  ngOnInit(): void {
    const move = this.move();
    this.form.controls.direction.setValue(move?.direction ?? this.direction());
    if (move) {
      this.form.patchValue({
        label: move.label,
        amount: amountText(move.amount, this.i18n.locale()),
        occurredOn: move.occurredOn,
      });
    }
    const prefill = this.prefill();
    if (!move && prefill) {
      this.form.patchValue({
        label: prefill.label,
        amount: amountText(prefill.amount, this.i18n.locale()),
      });
    }
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const value = this.form.getRawValue();
    if (this.lockedKeys().includes(value.occurredOn.slice(0, 7))) {
      this.error.set('treasury.lockedMove');
      return;
    }
    const move = this.move();
    const draft = {
      direction: value.direction,
      label: value.label.trim(),
      amount: parseAmount(value.amount, this.i18n.locale())!,
      occurredOn: value.occurredOn,
    };
    await this.run(() =>
      move ? this.store.update(move.id, draft) : this.store.add(this.householdId(), draft),
    );
  }

  async remove(): Promise<void> {
    const move = this.move();
    if (!move) {
      return;
    }
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    await this.run(() => this.store.remove(move.id));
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
