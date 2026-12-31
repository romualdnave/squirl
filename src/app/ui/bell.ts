import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Households } from '../core/households';
import { I18n, TranslatePipe } from '../core/i18n/i18n';
import { Notices } from '../core/notices';

/**
 * In the header, left of the profile: opens the notifications, with how many
 * are unread. On their list, a cog takes its place and opens their settings.
 */
@Component({
  selector: 'sq-bell',
  imports: [RouterLink, TranslatePipe],
  template: `
    @if (!list()) {
      <a routerLink="/notices" [attr.aria-label]="label()" data-testid="bell">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8.5a6 6 0 0 1 12 0c0 6.5 2.7 8.5 2.7 8.5H3.3S6 15 6 8.5" />
          <path d="M10.2 20.5a2.1 2.1 0 0 0 3.6 0" />
        </svg>
        @if (notices.unread(); as count) {
          <span class="count" [class.wide]="count > 9" aria-hidden="true">{{
            count > 9 ? '9+' : count
          }}</span>
        }
      </a>
    } @else if (households.current()) {
      <a
        routerLink="/notifications"
        [attr.aria-label]="'notif.settings' | t"
        data-testid="notices-settings"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
          />
        </svg>
      </a>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    /* As high as the profile's circle, for their centres to line up. */
    a {
      position: relative;
      display: grid;
      place-items: center;
      width: 44px;
      height: 40px;
      color: var(--ink);
    }
    svg {
      display: block;
    }
    /* A 44px touch target, also when the header slims it down. */
    a::after {
      content: '';
      position: absolute;
      inset: -8px 0;
    }
    .count {
      position: absolute;
      top: -1px;
      right: 3px;
      box-sizing: border-box;
      min-width: 20px;
      height: 20px;
      padding: 0 4px;
      border: 2px solid var(--paper);
      border-radius: 10px;
      background: var(--danger);
      color: #fffdf8;
      font-size: 11px;
      font-weight: 700;
      line-height: 16px;
      text-align: center;
    }
    .count.wide {
      right: 0;
    }
  `,
})
export class Bell {
  /** Whether the list of notifications is the screen shown. */
  readonly list = input(false);

  private readonly i18n = inject(I18n);
  protected readonly households = inject(Households);
  protected readonly notices = inject(Notices);

  protected readonly label = computed(() => {
    const count = this.notices.unread();
    return count > 1
      ? this.i18n.t('notif.unreadCount', { count })
      : this.i18n.t(count ? 'notif.unreadOne' : 'notif.title');
  });
}
