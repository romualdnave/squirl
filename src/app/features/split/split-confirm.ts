import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { SharePayment, ShareStatus } from '../../budget/shares';
import { SplitEdit, SplitSettings, parsePercent, shareChanges } from '../../budget/split-change';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents } from '../../core/money';
import { MoneyPipe } from '../../ui/money.pipe';

/** Shows what an edit of the split does to shares already paid, before it applies. */
@Component({
  selector: 'sq-split-confirm',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    <form (submit)="$event.preventDefault(); confirm()" novalidate>
      <p class="muted">{{ 'splitChange.intro' | t: { month: monthLabel() } }}</p>
      @if (typesPercent()) {
        <div class="percent">
          <label for="change-percent">{{ nameOf()(edit().manual!.userId) }}</label>
          <span>
            <input
              id="change-percent"
              class="amount"
              inputmode="decimal"
              autocomplete="off"
              [attr.aria-label]="'split.shareOf' | t: { name: nameOf()(edit().manual!.userId) }"
              [value]="percentText()"
              (input)="type($any($event.target).value)"
            />
            %
          </span>
        </div>
      }
      <ul data-testid="split-changes">
        @for (change of changes(); track change.userId) {
          <li [attr.data-change]="nameOf()(change.userId)">
            <div class="row">
              <span
                >{{ nameOf()(change.userId) }}
                <span class="muted">{{ percent()(change.coefficient) }}</span></span
              >
              <b>{{ change.share | money: 'eur' }}</b>
            </div>
            @if (change.was !== null) {
              <small class="muted">{{
                'splitChange.was' | t: { amount: (change.was | money: 'eur') }
              }}</small>
            }
            @if (change.status; as status) {
              <p class="effect" [class.over]="status.state === 'over'">{{ effect(status) }}</p>
            }
          </li>
        }
      </ul>
      @if (invalid() ? 'error.percent' : error(); as error) {
        <p class="form-error" role="alert">{{ $any(error) | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'share.confirm' | t }}
      </button>
      <button class="btn secondary" type="button" (click)="cancelled.emit()">
        {{ 'month.cancel' | t }}
      </button>
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    form > p:first-child {
      margin: 0 0 12px;
    }
    .percent,
    ul {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      margin: 0 0 12px;
      padding: 4px 14px;
    }
    .percent {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-block: 10px;
    }
    .percent label {
      margin: 0;
    }
    .percent input {
      width: 100px;
      margin: 0;
      padding-inline: 10px;
      text-align: right;
    }
    ul {
      list-style: none;
    }
    li {
      display: flex;
      flex-direction: column;
      padding: 10px 0;
    }
    li + li {
      border-top: 1px solid var(--line-soft);
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .row b {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    small {
      align-self: flex-end;
      font-size: 13px;
    }
    .effect {
      margin: 2px 0 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--warn);
    }
    .effect.over {
      color: var(--danger);
    }
    .btn + .btn {
      margin-top: 8px;
    }
  `,
})
export class SplitConfirm {
  private readonly i18n = inject(I18n);

  readonly settings = input.required<SplitSettings>();
  readonly edit = input.required<SplitEdit>();
  readonly payments = input.required<SharePayment[]>();
  readonly nameOf = input.required<(userId: string) => string>();
  /** Formats a coefficient: 0.5 → "50,00 %". */
  readonly percent = input.required<(coefficient: number) => string>();
  /** "janvier". */
  readonly monthLabel = input.required<string>();
  readonly busy = input(false);
  readonly error = input<MessageKey | null>(null);
  readonly confirmed = output<SplitEdit>();
  readonly cancelled = output<void>();

  /** Switching to the manual mode: its percentage is chosen here. */
  protected readonly typesPercent = computed(
    () => this.edit().mode === 'manual' && !!this.edit().manual,
  );
  private readonly share = linkedSignal(() => this.edit().manual?.share);
  protected readonly percentText = computed(() => {
    const share = this.edit().manual?.share;
    return share === null || share === undefined
      ? ''
      : formatCents(Math.round(share * 100), this.i18n.locale());
  });
  /** Said on confirming, not while typing. */
  protected readonly invalid = signal(false);

  /** The edit with the percentage typed here; null while that is not valid. */
  private readonly typed = computed<SplitEdit | null>(() => {
    const edit = this.edit();
    if (!this.typesPercent()) {
      return edit;
    }
    const share = this.share();
    return typeof share === 'number' ? { ...edit, manual: { ...edit.manual!, share } } : null;
  });
  protected readonly changes = computed(() => {
    const edit = this.typed();
    return (edit && shareChanges(this.settings(), edit, this.payments())) ?? [];
  });

  protected type(text: string): void {
    this.share.set(parsePercent(text));
    this.invalid.set(false);
  }

  protected effect(status: ShareStatus): string {
    const locale = this.i18n.locale();
    const money = (cents: number) => formatCents(cents, locale, { currency: true });
    const paid = this.i18n.t('splitChange.paid', { amount: money(status.paid) });
    const then =
      status.state === 'over'
        ? this.i18n.t('splitChange.over', { amount: money(status.over) })
        : status.state === 'partial'
          ? this.i18n.t('splitChange.rest', { amount: money(status.rest) })
          : this.i18n.t('splitChange.settled');
    return `${paid} ${then}`;
  }

  protected confirm(): void {
    const edit = this.typed();
    if (edit) {
      this.confirmed.emit(edit);
    } else {
      this.invalid.set(true);
    }
  }
}
