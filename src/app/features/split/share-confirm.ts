import { Component, inject, input, output, signal } from '@angular/core';
import { today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { MoneyPipe } from '../../ui/money.pipe';

/** What a share confirmation is about. */
export interface ShareToMark {
  monthId: string;
  userId: string;
  /** The member's first name. */
  name: string;
  /** The signed-in member's own share. */
  mine: boolean;
  /** Cents to mark paid: the share, or what is left of it. */
  amount: number;
  /** Only the rest of the share is left to pay. */
  rest: boolean;
}

/** Confirms that a share (or its rest) was paid into the shared account, on a date. */
@Component({
  selector: 'sq-share-confirm',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    <form (submit)="$event.preventDefault(); confirm()" novalidate>
      <p class="question">
        @if (share().mine) {
          {{ (share().rest ? 'share.askMineRest' : 'share.askMine') | t }}
        } @else {
          {{ (share().rest ? 'share.askOtherRest' : 'share.askOther') | t: { name: share().name } }}
        }
      </p>
      <div class="amount-box">
        <span>{{
          (share().rest ? 'share.rest' : 'share.ofMonth') | t: { month: monthLabel() }
        }}</span>
        <b data-testid="confirm-amount">{{ share().amount | money: 'eur' }}</b>
      </div>
      <label for="share-date">{{ 'share.paidOnLabel' | t }}</label>
      <input
        id="share-date"
        type="date"
        [value]="date()"
        (change)="date.set($any($event.target).value)"
        required
      />
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'share.confirm' | t }}
      </button>
      <button class="btn secondary" type="button" (click)="done.emit()">
        {{ 'month.cancel' | t }}
      </button>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    .question {
      margin: 0 0 12px;
      font-weight: 600;
    }
    .amount-box {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 12px 14px;
      margin-bottom: 12px;
    }
    .amount-box b {
      font-size: 20px;
      font-variant-numeric: tabular-nums;
    }
    .btn + .btn {
      margin-top: 8px;
    }
  `,
})
export class ShareConfirm {
  private readonly months = inject(Months);

  readonly share = input.required<ShareToMark>();
  /** "janvier 2027". */
  readonly monthLabel = input.required<string>();
  readonly done = output<void>();

  protected readonly date = signal(today());
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  async confirm(): Promise<void> {
    const share = this.share();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.date())) {
      this.error.set('error.required');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.addSharePayment(share.monthId, share.userId, share.amount, this.date());
      this.done.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
