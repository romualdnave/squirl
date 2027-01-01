import { Component, computed, input } from '@angular/core';
import { Logo } from '../../ui/logo';

/** The mark of a notification: who did it, or what it is about when it comes from Squirl. */
@Component({
  selector: 'sq-notice-icon',
  imports: [Logo],
  template: `
    @if (type() === 'release') {
      <sq-logo [size]="21" />
    } @else if (initial()) {
      {{ initial() }}
    } @else {
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        @switch (shape()) {
          @case ('month') {
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          }
          @case ('share') {
            <path d="M12 3.5v8.5l6 6A8.5 8.5 0 1 1 12 3.5Z" />
            <path d="M16 4.5A8.5 8.5 0 0 1 20.5 12H16Z" />
          }
          @case ('member') {
            <circle cx="12" cy="8" r="4" />
            <path d="M4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6" />
          }
          @default {
            <circle cx="12" cy="12" r="8.5" />
            <path d="M12 7.5V12l3 2" />
          }
        }
      </svg>
    }
  `,
  host: {
    'aria-hidden': 'true',
    '[class.release]': "type() === 'release'",
    '[class.person]': '!!initial()',
  },
  styles: `
    :host {
      display: grid;
      place-items: center;
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: #d6e8da;
      color: var(--pen-dark);
      font-weight: 700;
    }
    :host(.person) {
      background: #c9b27a;
      color: var(--ink);
    }
    :host(.release) {
      background: var(--pen);
      color: var(--paper);
    }
  `,
})
export class NoticeIcon {
  readonly type = input.required<string>();
  /** The other member's, for what they did. */
  readonly initial = input('');

  protected readonly shape = computed(() => {
    switch (this.type()) {
      case 'N2':
        return 'month';
      case 'N6':
      case 'N6+':
        return 'share';
      case 'N11':
        return 'member';
      default:
        return 'reminder';
    }
  });
}
