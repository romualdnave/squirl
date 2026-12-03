import { Injectable, computed, inject, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { I18n } from './i18n/i18n';
import { call } from './call';
import { Supabase } from './supabase';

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

  private readonly ready: Promise<void>;

  constructor() {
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
        options: { data: { name, locale: this.i18n.lang(), invite } },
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

  /** Merges values into the account's metadata. */
  async updateMetadata(values: Record<string, unknown>): Promise<void> {
    const data = await call(this.supabase.client.auth.updateUser({ data: values }));
    const session = this.session();
    if (session && data.user) {
      this.session.set({ ...session, user: data.user });
    }
  }

  async signOut(): Promise<void> {
    await this.supabase.client.auth.signOut();
    this.session.set(null);
  }
}
