import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { accountDraft } from '../../core/account-draft';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { Onboarding } from '../../core/onboarding';
import { FieldError } from '../../ui/field-error';

const SIX_DIGITS = /^\s*\d{6}\s*$/;

/**
 * The 6-digit code sent after signing up. One message at a time: the one of
 * the last action replaces the others. The code is checked as soon as it has
 * six digits.
 */
@Component({
  selector: 'sq-verify',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <h1>{{ 'verify.title' | t }}</h1>
    <p class="muted">
      {{ body()[0] }}<strong class="email" data-testid="verify-email">{{ email() }}</strong
      >{{ body()[1] }}
    </p>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="code">{{ 'field.code' | t }}</label>
      <input
        id="code"
        class="code"
        formControlName="code"
        inputmode="numeric"
        autocomplete="one-time-code"
        maxlength="6"
      />
      <sq-field-error [control]="form.controls.code" [submitted]="submitted()" />
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      @if (resent()) {
        <p class="notice" role="status">{{ 'verify.resent' | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ (checking() ? 'verify.checking' : 'verify.submit') | t }}
      </button>
      <p class="spam">{{ 'verify.spam' | t }}</p>
      <button class="btn link" type="button" (click)="resend()" [disabled]="busy()">
        {{ 'verify.resend' | t }}
      </button>
      <button class="btn link" type="button" (click)="editEmail()">
        {{ 'verify.editEmail' | t }}
      </button>
    </form>
  `,
  styles: `
    .email {
      color: var(--ink);
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .spam {
      margin: 18px 0 0;
      color: var(--muted);
      font-size: 14px;
      text-align: center;
    }
  `,
})
export class Verify {
  private readonly auth = inject(Auth);
  private readonly i18n = inject(I18n);
  private readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);

  /** Query parameter: the address the code was sent to. */
  readonly email = input('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(SIX_DIGITS)]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  /** The code is being checked: the button says so. */
  protected readonly checking = signal(false);
  protected readonly resent = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  /** The sentence around the address, which is shown in bold. */
  protected readonly body = computed(() => {
    const [before, after = ''] = this.i18n.t('verify.body', { email: '\u0000' }).split('\u0000');
    return [before, after];
  });

  constructor() {
    // Typed or filled in by the phone, six digits are checked right away.
    this.form.controls.code.valueChanges.pipe(takeUntilDestroyed()).subscribe((code) => {
      if (SIX_DIGITS.test(code) && !this.busy()) {
        void this.submit();
      }
    });
  }

  async submit(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.submitted.set(true);
    this.resent.set(false);
    // The control, not the form: the form's status lags behind while the value changes.
    if (this.form.controls.code.invalid) {
      this.error.set(null);
      return;
    }
    this.busy.set(true);
    this.checking.set(true);
    this.error.set(null);
    try {
      await this.auth.verifySignUp(this.email(), this.form.getRawValue().code.trim());
      accountDraft.clear();
      await this.onboarding.afterSignIn();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
      this.checking.set(false);
    }
  }

  async resend(): Promise<void> {
    this.busy.set(true);
    this.submitted.set(false);
    this.form.controls.code.markAsUntouched();
    this.error.set(null);
    this.resent.set(false);
    try {
      await this.auth.resendSignUp(this.email());
      this.resent.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** Back to the form the code was asked from, as it was, to correct the address. */
  protected async editEmail(): Promise<void> {
    const draft = accountDraft.get() ?? {
      from: 'signup' as const,
      name: '',
      email: this.email(),
      password: '',
    };
    accountDraft.set(draft);
    const invite = pendingInvite.get();
    await this.router.navigate([draft.from === 'signin' ? '/signin' : '/signup'], {
      queryParams: invite ? { invite } : {},
    });
  }
}
