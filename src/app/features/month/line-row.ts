import { Component, computed, inject, input, output } from '@angular/core';
import { LineView } from '../../budget/budget';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { MoneyPipe } from '../../ui/money.pipe';
import { StatusPill } from '../../ui/status-pill';

/** One line of the month: label, kind, comment, paid on budget and status. */
@Component({
  selector: 'sq-line-row',
  imports: [TranslatePipe, MoneyPipe, StatusPill],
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
        <span class="text">
          <span class="label">{{ view().line.label }}</span>
          @if (!sub()) {
            <span class="meta">{{ kindKey() | t }}{{ count() ? ' · ' + count() : '' }}</span>
          }
          @if (view().line.comment) {
            <em class="comment">{{ view().line.comment }}</em>
          }
        </span>
        <span class="side">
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
              }
            }
          </span>
          <span class="status">
            @if (view().childOver && view().status !== 'over') {
              <span class="alert" title="!">!</span>
            }
            <sq-status [status]="view().status" [delta]="view().delta" />
          </span>
        </span>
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
    .main {
      flex: 1;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      cursor: pointer;
      min-width: 0;
    }
    .sub .main {
      padding: 9px 14px 9px 18px;
    }
    .text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .label {
      font-weight: 600;
    }
    .sub .label {
      font-weight: 500;
      font-size: 15px;
    }
    .meta {
      color: var(--muted);
      font-size: 13px;
    }
    .comment {
      color: var(--muted);
      font-size: 13px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .side {
      flex: none;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 4px;
    }
    .amount {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .status {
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
  readonly open = output<void>();
  readonly toggle = output<void>();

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
