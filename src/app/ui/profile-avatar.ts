import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { Households } from '../core/households';
import { TranslatePipe } from '../core/i18n/i18n';

/**
 * The account's initial, in the header of the signed-in screens: opens the
 * profile.
 */
@Component({
  selector: 'sq-profile-avatar',
  imports: [RouterLink, TranslatePipe],
  template: `
    <a
      class="me"
      routerLink="/profile"
      [attr.aria-label]="'profile.open' | t"
      data-testid="profile-link"
      >{{ initial() }}</a
    >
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
    /* A 44px touch target, also when the header slims it down to 32px. */
    .me::after {
      content: '';
      position: absolute;
      inset: -8px;
    }
  `,
})
export class ProfileAvatar {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);

  /** The first name in the household, or else the account's. */
  protected readonly initial = computed(() => {
    const id = this.auth.user()?.id;
    const member = this.households.current()?.members.find((m) => m.userId === id);
    const name = member?.displayName || this.auth.name() || this.auth.user()?.email || '';
    return name.charAt(0).toUpperCase();
  });
}
