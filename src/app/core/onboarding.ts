import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from './auth';
import { Households } from './households';
import { MessageKey } from './i18n/messages';
import { pendingInvite } from './invite-code';
import { Push } from './push';

/** A message for the next screen, such as an expired or declined invitation. */
export interface Notice {
  key: MessageKey;
  params?: Record<string, string>;
  /** "warn" for something that went wrong, "info" for what the person did. */
  tone: 'warn' | 'info';
}

/**
 * What happens right after signing in or confirming an account: open the
 * invitation met before, to confirm or decline it, or else the household home,
 * or the "create or join" screen when there is none.
 */
@Injectable({ providedIn: 'root' })
export class Onboarding {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly router = inject(Router);
  private readonly push = inject(Push);

  /** A message for the start or sign-in screen, shown once. */
  readonly notice = signal<Notice | null>(null);

  async afterSignIn(): Promise<void> {
    const household = await this.households.load();
    const code = this.pendingCode();

    // An enabled device now notifies the account signed in on it.
    void this.push.sync().catch(() => undefined);

    if (code && !household) {
      // The account joins only once the person confirms (issue #72).
      pendingInvite.set(code);
      await this.router.navigate(['/join', code]);
      return;
    }
    if (code) {
      await this.forgetInvite();
    }
    await this.router.navigateByUrl(household ? '/home' : '/start');
  }

  /** The invitation met before signing in, on this device or in the account. */
  pendingCode(): string | null {
    return pendingInvite.get() ?? this.metadataInvite();
  }

  /** Forgets the invitation met before signing in, once joined or declined. */
  async forgetInvite(): Promise<void> {
    pendingInvite.clear();
    if (this.metadataInvite()) {
      await this.auth.updateMetadata({ invite: null }).catch(() => undefined);
    }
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
}
