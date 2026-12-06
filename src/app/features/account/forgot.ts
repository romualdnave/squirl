import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Onboarding } from '../../core/onboarding';
import { FieldError } from '../../ui/field-error';

@Component({
  selector: 'sq-forgot',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError],
  template: `
    <h1>{{ 'forgot.title' | t }}</h1>
    @if (step() === 'email') {
      <p class="muted">{{ 'forgot.body' | t }}</p>
      <form [formGroup]="emailForm" (ngSubmit)="send()" novalidate>
        <label for="email">{{ 'field.email' | t }}</label>
        <input id="email" type="email" formControlName="email" autocomplete="email" />
        <sq-field-error [control]="emailForm.controls.email" [submitted]="submitted()" />
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="submit" [disabled]="busy()">
          {{ 'forgot.send' | t }}
        </button>
      </form>
    } @else {
      <p class="muted">{{ 'forgot.sent' | t: { email: emailForm.getRawValue().email } }}</p>
      <form [formGroup]="resetForm" (ngSubmit)="reset()" novalidate>
        <label for="code">{{ 'field.code' | t }}</label>
        <input
          id="code"
          class="code"
          formControlName="code"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
        />
        <sq-field-error [control]="resetForm.controls.code" [submitted]="submitted()" />
        <label for="password">{{ 'field.newPassword' | t }}</label>
        <input
          id="password"
          type="password"
          formControlName="password"
          autocomplete="new-password"
        />
        <p class="hint">{{ 'field.passwordHint' | t }}</p>
        <sq-field-error [control]="resetForm.controls.password" [submitted]="submitted()" />
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="submit" [disabled]="busy()">
          {{ 'forgot.submit' | t }}
        </button>
      </form>
    }
    <p class="switch centered">
      <a routerLink="/signin">{{ 'signup.toSignin' | t }}</a>
    </p>
  `,
})
export class Forgot {
  private readonly auth = inject(Auth);
  private readonly onboarding = inject(Onboarding);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly step = signal<'email' | 'code'>('email');
  protected readonly emailForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly resetForm = this.fb.group({
    code: ['', [Validators.required, Validators.pattern(/^\s*\d{6}\s*$/)]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  async send(): Promise<void> {
    this.submitted.set(true);
    if (this.emailForm.invalid || this.busy()) {
      return;
    }
    await this.run(async () => {
      await this.auth.sendPasswordReset(this.emailForm.getRawValue().email.trim());
      this.submitted.set(false);
      this.step.set('code');
    });
  }

  async reset(): Promise<void> {
    this.submitted.set(true);
    if (this.resetForm.invalid || this.busy()) {
      return;
    }
    const { code, password } = this.resetForm.getRawValue();
    await this.run(async () => {
      await this.auth.resetPassword(
        this.emailForm.getRawValue().email.trim(),
        code.trim(),
        password,
      );
      await this.onboarding.afterSignIn();
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
