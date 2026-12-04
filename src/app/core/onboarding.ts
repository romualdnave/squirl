import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from './auth';
import { errorMessage } from './errors';
import { Households } from './households';
import { MessageKey } from './i18n/messages';
import { pendingInvite } from './invite-code';
import { Push } from './push';

/**
 * What happens right after signing in or confirming an account: join the
 * household of a pending invitation, then open the household home, or the
 * "create or join" screen when there is none.
 */
@Injectable({ providedIn: 'root' })
export class Onboarding {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly router = inject(Router);
  private readonly push = inject(Push);

  /** A message for the start screen, such as an expired invitation. */
  readonly notice = signal<MessageKey | null>(null);

  async afterSignIn(): Promise<void> {
    let household = await this.households.load();
    const code = pendingInvite.get() ?? this.metadataInvite();

    if (code && !household) {
      try {
        await this.households.join(code, this.displayName());
        household = this.households.current() ?? null;
      } catch (error) {
        this.notice.set(errorMessage(error));
      }
    }
    if (code) {
      await this.forgetInvite();
    }
    // An enabled device now notifies the account signed in on it.
    void this.push.sync().catch(() => undefined);
    await this.router.navigateByUrl(household ? '/home' : '/start');
  }

  async signOut(): Promise<void> {
    // The next account on this device starts with notifications off.
    await this.push.forget().catch(() => undefined);
    await this.auth.signOut();
    this.households.reset();
    await this.router.navigateByUrl('/signin');
  }

  /** First name for the household: the one given at sign-up, or the start of the email. */
  displayName(): string {
    return this.auth.name() || (this.auth.user()?.email ?? '').split('@')[0] || '?';
  }

  private metadataInvite(): string | null {
    const value = this.auth.user()?.user_metadata?.['invite'];
    return typeof value === 'string' && value ? value : null;
  }

  private async forgetInvite(): Promise<void> {
    pendingInvite.clear();
    if (this.metadataInvite()) {
      await this.auth.updateMetadata({ invite: null }).catch(() => undefined);
    }
  }
}
