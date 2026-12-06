import { Component, OnDestroy, OnInit, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { accountDraft } from '../../core/account-draft';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { Onboarding } from '../../core/onboarding';
import { FieldError } from '../../ui/field-error';
import { InviteBanner } from '../household/invite-banner';

@Component({
  selector: 'sq-signin',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError, InviteBanner],
  template: `
    <h1>{{ 'signin.title' | t }}</h1>
    @if (onboarding.notice(); as notice) {
      <p
        class="banner"
        [class.warn]="notice.tone === 'warn'"
        [attr.role]="notice.tone === 'warn' ? 'alert' : 'status'"
        data-testid="signin-notice"
      >
        {{ notice.key | t: notice.params }}
      </p>
    }
    @if (invite()) {
      <sq-invite-banner [code]="invite()!" />
    }
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="email">{{ 'field.email' | t }}</label>
      <input id="email" type="email" formControlName="email" autocomplete="email" />
      <sq-field-error [control]="form.controls.email" [submitted]="submitted()" />

      <label for="password">{{ 'field.password' | t }}</label>
      <input
        id="password"
        type="password"
        formControlName="password"
        autocomplete="current-password"
      />
      <sq-field-error [control]="form.controls.password" [submitted]="submitted()" />

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'signin.submit' | t }}
      </button>
      <a class="btn link" routerLink="/forgot">{{ 'signin.forgot' | t }}</a>
    </form>
    <p class="switch">
      {{ 'signin.noAccount' | t }}
      <a routerLink="/signup" [queryParams]="invite() ? { invite: invite() } : {}">{{
        'signin.toSignup' | t
      }}</a>
    </p>
  `,
})
export class SignIn implements OnInit, OnDestroy {
  private readonly auth = inject(Auth);
  protected readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);

  /** Query parameter: the invitation that led here. */
  readonly invite = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  /** Back from the code screen to correct the address: the form as it was. */
  ngOnInit(): void {
    const draft = accountDraft.take('signin');
    if (draft) {
      this.form.setValue({ email: draft.email, password: draft.password });
    }
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const { email, password } = this.form.getRawValue();
    const invite = this.invite();
    if (invite) {
      pendingInvite.set(invite);
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signIn(email.trim(), password);
      await this.onboarding.afterSignIn();
    } catch (error) {
      const message = errorMessage(error);
      if (message === 'error.emailNotConfirmed') {
        await this.auth.resendSignUp(email.trim()).catch(() => undefined);
        accountDraft.set({ from: 'signin', name: '', email: email.trim(), password });
        await this.router.navigate(['/verify'], { queryParams: { email: email.trim() } });
        return;
      }
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.onboarding.notice.set(null);
  }
}
