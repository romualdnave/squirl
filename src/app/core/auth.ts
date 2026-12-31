import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session, User } from '@supabase/supabase-js';
import { I18n } from './i18n/i18n';
import { call } from './call';
import { latestRelease } from './changelog';
import { Supabase } from './supabase';

/** Supabase keeps the session under "sb-<project>-auth-token". */
function hasStoredSession(): boolean {
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token$/.test(key));
  } catch {
    return false;
  }
}

/**
 * Accounts. Every confirmation (sign-up, new password) is a 6-digit code typed
 * in the app rather than a link, so it works whichever device reads the email.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly supabase = inject(Supabase);
  private readonly i18n = inject(I18n);

  readonly session = signal<Session | null>(null);
  readonly user = computed(() => this.session()?.user ?? null);
  /** First name given at sign-up. */
  readonly name = computed(() => String(this.user()?.user_metadata?.['name'] ?? ''));

  /** Whether a session was kept on this device when the app started: it is likely still valid. */
  readonly returning: boolean;

  private readonly ready: Promise<void>;

  constructor() {
    this.returning = this.supabase.configured && hasStoredSession();
    if (!this.supabase.configured) {
      this.ready = Promise.resolve();
      return;
    }
    const auth = this.supabase.client.auth;
    auth.onAuthStateChange((_event, session) => this.session.set(session));
    this.ready = auth.getSession().then(({ data }) => this.session.set(data.session));
  }

  /** Resolves once the stored session, if any, has been read. */
  whenReady(): Promise<void> {
    return this.ready;
  }

  async signUp(email: string, password: string, name: string, invite: string | null) {
    const data = await call(
      this.supabase.client.auth.signUp({
        email,
        password,
        // A new account has no patch notes to catch up on, nor a release to hear about.
        options: {
          data: {
            name,
            locale: this.i18n.lang(),
            invite,
            lastSeenRelease: latestRelease,
            joinedRelease: latestRelease,
          },
        },
      }),
    );
    // With confirmations on, an address that already has an account comes back
    // without identities instead of an error.
    if (data.user && data.user.identities?.length === 0) {
      throw { code: 'user_already_exists' };
    }
    return data;
  }

  async verifySignUp(email: string, token: string): Promise<void> {
    const data = await call(this.supabase.client.auth.verifyOtp({ email, token, type: 'email' }));
    this.session.set(data.session);
  }

  async resendSignUp(email: string): Promise<void> {
    await call(this.supabase.client.auth.resend({ type: 'signup', email }));
  }

  async signIn(email: string, password: string): Promise<void> {
    const data = await call(this.supabase.client.auth.signInWithPassword({ email, password }));
    this.session.set(data.session);
  }

  async sendPasswordReset(email: string): Promise<void> {
    await call(this.supabase.client.auth.resetPasswordForEmail(email));
  }

  async resetPassword(email: string, token: string, password: string): Promise<void> {
    const data = await call(
      this.supabase.client.auth.verifyOtp({ email, token, type: 'recovery' }),
    );
    this.session.set(data.session);
    await call(this.supabase.client.auth.updateUser({ password }));
  }

  /**
   * Checks the current password before a sensitive change. A wrong one comes
   * back as `wrong_current`, not as a failed sign-in.
   */
  async checkPassword(password: string): Promise<void> {
    const email = this.user()?.email ?? '';
    try {
      await this.signIn(email, password);
    } catch (error) {
      if ((error as { code?: unknown })?.code === 'invalid_credentials') {
        throw { code: 'wrong_current' };
      }
      throw error;
    }
  }

  /** Asks for a new address: a code goes to the current one and to the new one. */
  async changeEmail(email: string): Promise<void> {
    const data = await call(this.supabase.client.auth.updateUser({ email }));
    this.keepUser(data.user);
  }

  /** Confirms one of the two codes of an address change. */
  async confirmEmailChange(email: string, token: string): Promise<void> {
    const data = await call(
      this.supabase.client.auth.verifyOtp({ email, token, type: 'email_change' }),
    );
    if (data.session) {
      this.session.set(data.session);
    } else {
      this.keepUser(data.user);
    }
  }

  async changePassword(password: string): Promise<void> {
    await call(this.supabase.client.auth.updateUser({ password }));
  }

  /** Merges values into the account's metadata. */
  async updateMetadata(values: Record<string, unknown>): Promise<void> {
    const data = await call(this.supabase.client.auth.updateUser({ data: values }));
    this.keepUser(data.user);
  }

  private keepUser(user: User | null | undefined): void {
    const session = this.session();
    if (session && user?.id) {
      this.session.set({ ...session, user });
    }
  }

  async signOut(): Promise<void> {
    const auth = this.supabase.client.auth;
    const { error } = await auth.signOut();
    if (error) {
      // Offline, signing out everywhere fails and keeps the session: at least
      // leave this device.
      await auth.signOut({ scope: 'local' });
    }
    this.session.set(null);
  }
}
