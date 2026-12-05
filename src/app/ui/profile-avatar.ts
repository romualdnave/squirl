import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Auth } from '../core/auth';
import { Households } from '../core/households';
import { TranslatePipe } from '../core/i18n/i18n';
import { WhatsNew } from '../core/whats-new';

/**
 * The account's initial, in the header of every signed-in screen: opens the
 * profile, and marks it as the current page there. A dot marks unread patch notes.
 */
@Component({
  selector: 'sq-profile-avatar',
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    <a
      class="me"
      routerLink="/profile"
      routerLinkActive
      ariaCurrentWhenActive="page"
      [attr.aria-label]="'profile.open' | t"
      data-testid="profile-link"
      >{{ initial() }}
      @if (notes.unread()) {
        <span class="dot" [attr.aria-label]="'notes.unread' | t"></span>
      }
    </a>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    .me {
      position: relative;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--pen);
      color: var(--paper);
      font: 700 16px var(--font-text);
      text-decoration: none;
    }
    .dot {
      position: absolute;
      top: 0;
      right: 0;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid var(--paper);
      background: var(--danger);
    }
  `,
})
export class ProfileAvatar {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  protected readonly notes = inject(WhatsNew);

  /** The first name in the household, or else the account's. */
  protected readonly initial = computed(() => {
    const id = this.auth.user()?.id;
    const member = this.households.current()?.members.find((m) => m.userId === id);
    const name = member?.displayName || this.auth.name() || this.auth.user()?.email || '';
    return name.charAt(0).toUpperCase();
  });
}
