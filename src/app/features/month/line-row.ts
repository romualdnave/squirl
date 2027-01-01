import { Component, computed, inject, input, output } from '@angular/core';
import { LineView } from '../../budget/budget';
import { budgetChange } from '../../budget/prepare';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { BudgetChange } from '../../ui/budget-change';
import { MoneyPipe } from '../../ui/money.pipe';
import { StatusPill } from '../../ui/status-pill';

/** One line of the month: label, kind, comment, paid on budget and status. */
@Component({
  selector: 'sq-line-row',
  imports: [TranslatePipe, MoneyPipe, StatusPill, BudgetChange],
  template: `
    <div class="row" [class.sub]="sub()">
      @if (view().children.length) {
        <button
          type="button"
          class="fold"
          [class.open]="expanded()"
          (click)="toggle.emit()"
          [attr.aria-expanded]="expanded()"
          [attr.aria-label]="'month.expand' | t"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      }
      <button type="button" class="main" (click)="open.emit()">
        <span class="line">
          <span class="title">{{ view().line.label }}</span>
          <span class="amount">
            @switch (view().status) {
              @case ('todo') {
                <span class="muted">{{ view().paid | money }} / </span
                ><b>{{ view().budget | money }}</b>
              }
              @case ('partial') {
                <b>{{ view().paid | money }}</b><span class="muted">
                  / {{ view().budget | money }}</span
                >
              }
              @case ('over') {
                <b>{{ view().paid | money }}</b><span class="muted">
                  / {{ view().budget | money }}</span
                >
              }
              @case ('none') {
                <span class="muted">{{ 0 | money }}</span>
              }
              @case ('catchup') {
                <b>{{ view().budget | money }}</b>
              }
              @default {
                <b>{{ view().paid | money }}</b>
                @if (view().status === 'paid' && view().delta > 0) {
                  <span class="muted"> / {{ view().budget | money }}</span>
                }
              }
            }
          </span>
        </span>
        <span class="line">
          @if (!sub()) {
            <span class="meta">{{ kindKey() | t }}{{ count() ? ' · ' + count() : '' }}</span>
          } @else {
            <em class="comment">{{ view().line.comment }}</em>
          }
          <span class="status">
            @if (preparing()) {
              <sq-budget-change [change]="change()" />
            }
            @if (view().childOver && view().status !== 'over') {
              <span class="alert" title="!">!</span>
            }
            <sq-status [status]="view().status" [delta]="view().delta" />
          </span>
        </span>
        @if (!sub() && view().line.comment) {
          <em class="comment">{{ view().line.comment }}</em>
        }
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .row {
      display: flex;
      align-items: stretch;
    }
    .fold {
      flex: none;
      width: 32px;
      margin-right: -8px;
      border: 0;
      background: none;
      color: var(--muted);
      cursor: pointer;
      display: grid;
      place-items: center;
    }
    .fold svg {
      transition: transform 0.15s ease;
    }
    .fold.open svg {
      transform: rotate(90deg);
    }
    /* Two rows: the title and the amounts, then the subtitle and what is left. */
    .main {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 14px;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
      min-width: 0;
    }
    .line {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .line:first-child {
      align-items: baseline;
    }
    .line > :first-child {
      min-width: 0;
    }
    .sub .main {
      padding: 9px 14px 9px 18px;
    }
    .title,
    .amount {
      font-size: 15px;
      line-height: 24px;
    }
    .title {
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .sub .title {
      font-weight: 500;
    }
    .meta,
    .comment {
      color: var(--muted);
      font-size: 13px;
    }
    .comment {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .amount {
      flex: none;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .status {
      flex: none;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .alert {
      display: grid;
      place-items: center;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: var(--danger-soft);
      color: var(--danger);
      font-size: 12px;
      font-weight: 800;
    }
  `,
})
export class LineRow {
  readonly view = input.required<LineView>();
  readonly sub = input(false);
  readonly expanded = input(false);
  /** The month has not begun: what changes from the month before shows. */
  readonly preparing = input(false);
  readonly open = output<void>();
  readonly toggle = output<void>();

  protected readonly change = computed(() => budgetChange(this.view()));
  protected readonly kindKey = computed(() => `kind.${this.view().line.kind}` as MessageKey);
  private readonly i18n = inject(I18n);

  /** "4 items" for a line with sub-lines, "2 payments" otherwise. */
  protected readonly count = computed(() => {
    const view = this.view();
    const subLines = view.children.length;
    if (subLines) {
      return subLines === 1
        ? this.i18n.t('month.subLine')
        : this.i18n.t('month.subLines', { count: subLines });
    }
    const payments = view.payments.length;
    if (payments) {
      return payments === 1
        ? this.i18n.t('month.payment')
        : this.i18n.t('month.payments', { count: payments });
    }
    return '';
  });
}
