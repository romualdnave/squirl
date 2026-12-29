import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';

/** The way to the whole history, stuck under the latest entries. */
@Component({
  selector: 'sq-history-link',
  imports: [RouterLink, TranslatePipe],
  template: `
    <a class="card" routerLink="/treasury/history" data-testid="treasury-all">
      <svg
        class="clock"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 5v5h5" />
        <path d="M4.6 10a8 8 0 1 1-.6 4" />
        <path d="M12 8v4.5l3 2" />
      </svg>
      <span class="text">
        <b>{{ 'treasury.all' | t }}</b>
        @if (summary(); as summary) {
          <span class="muted appear">{{ summary }}</span>
        } @else {
          <span class="wait"><i class="sk" style="width: 190px; height: 10px"></i></span>
        }
      </span>
      <svg
        class="chevron"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }
    a {
      display: flex;
      align-items: center;
      gap: 14px;
      min-height: 64px;
      padding: 12px 16px;
      border-top: 0;
      border-top-left-radius: 0;
      border-top-right-radius: 0;
      color: inherit;
      text-decoration: none;
    }
    .clock,
    .chevron {
      flex: none;
    }
    .clock {
      color: var(--pen);
    }
    .text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      line-height: 1.35;
    }
    .text .muted {
      font-size: 14px;
    }
    .wait {
      display: flex;
      align-items: center;
      height: 19px;
    }
  `,
})
export class HistoryLink {
  /** "18 opérations, depuis octobre 2025"; empty until they are read. */
  readonly summary = input('');
}
