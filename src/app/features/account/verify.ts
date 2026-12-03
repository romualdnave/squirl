import { Component, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Onboarding } from '../../core/onboarding';
import { FieldError } from '../../ui/field-error';

@Component({
  selector: 'sq-verify',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <h1>{{ 'verify.title' | t }}</h1>
    <p class="muted">{{ 'verify.body' | t: { email: email() } }}</p>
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
        <p class="notice">{{ 'verify.resent' | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'verify.submit' | t }}
      </button>
      <button class="btn link" type="button" (click)="resend()" [disabled]="busy()">
        {{ 'verify.resend' | t }}
      </button>
    </form>
  `,
})
export class Verify {
  private readonly auth = inject(Auth);
  private readonly onboarding = inject(Onboarding);

  /** Query parameter: the address the code was sent to. */
  readonly email = input('');

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required, Validators.pattern(/^\s*\d{6}\s*$/)]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly resent = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.verifySignUp(this.email(), this.form.getRawValue().code.trim());
      await this.onboarding.afterSignIn();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  async resend(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.resendSignUp(this.email());
      this.resent.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
