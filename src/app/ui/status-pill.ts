import { Component, input } from '@angular/core';
import { Status } from '../budget/budget';
import { TranslatePipe } from '../core/i18n/i18n';
import { MoneyPipe } from './money.pipe';

/** The status of a line: "To pay", "Paid", "+16,40", "Left 137,60"… */
@Component({
  selector: 'sq-status',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    @switch (status()) {
      @case ('none') {
        <span class="pill none">—</span>
      }
      @case ('todo') {
        <span class="pill todo">{{ 'status.todo' | t }}</span>
      }
      @case ('partial') {
        <span class="pill partial">{{ 'month.remaining' | t: { amount: (delta() | money) } }}</span>
      }
      @case ('paid') {
        <span class="pill ok">
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
          {{ 'status.paid' | t }}
        </span>
      }
      @case ('over') {
        <span class="pill over">+{{ -delta() | money }}</span>
      }
      @case ('unbudgeted') {
        <span class="pill neutral">{{ 'status.unbudgeted' | t }}</span>
      }
      @case ('catchup') {
        <span class="pill neutral">{{ 'status.catchup' | t }}</span>
      }
    }
  `,
  styles: `
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      border-radius: 99px;
      padding: 2px 9px;
      font-size: 13px;
      font-weight: 700;
      white-space: nowrap;
    }
    .none {
      color: var(--faint);
      padding: 2px 4px;
    }
    .todo {
      background: var(--warn-soft);
      color: var(--warn);
    }
    .partial {
      color: var(--muted);
      font-weight: 600;
      padding: 2px 0;
    }
    .ok {
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .over {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .neutral {
      background: var(--line-soft);
      color: var(--muted);
    }
  `,
})
export class StatusPill {
  readonly status = input.required<Status>();
  /** Budget − paid, in cents. */
  readonly delta = input(0);
}
