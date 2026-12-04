import { Component, inject, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { FieldError } from '../../ui/field-error';

const code = [Validators.required, Validators.pattern(/^\s*\d{6}\s*$/)];

/**
 * A new email address: after the current password, a code goes to each
 * address, and both confirm the change.
 */
@Component({
  selector: 'sq-email-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <p class="muted">{{ 'profile.emailBody' | t }}</p>
    @if (!sent()) {
      <form [formGroup]="askForm" (ngSubmit)="send()" novalidate>
        <label for="profile-email">{{ 'field.newEmail' | t }}</label>
        <input
          id="profile-email"
          type="email"
          formControlName="email"
          autocomplete="email"
          autocapitalize="none"
        />
        <sq-field-error [control]="askForm.controls.email" [submitted]="submitted()" />
        <label for="profile-email-password">{{ 'field.currentPassword' | t }}</label>
        <input
          id="profile-email-password"
          type="password"
          formControlName="password"
          autocomplete="current-password"
        />
        <sq-field-error [control]="askForm.controls.password" [submitted]="submitted()" />
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="submit" [disabled]="busy()">
          {{ 'profile.emailSend' | t }}
        </button>
      </form>
    } @else {
      <form [formGroup]="codeForm" (ngSubmit)="confirm()" novalidate>
        <label for="profile-code-current">{{
          'profile.codeAt' | t: { email: currentEmail }
        }}</label>
        @if (okCurrent()) {
          <p class="hint">✓</p>
        } @else {
          <input
            id="profile-code-current"
            class="code"
            formControlName="current"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
          />
          <sq-field-error [control]="codeForm.controls.current" [submitted]="submitted()" />
        }
        <label for="profile-code-new">{{ 'profile.codeAt' | t: { email: newEmail() } }}</label>
        @if (okNew()) {
          <p class="hint">✓</p>
        } @else {
          <input
            id="profile-code-new"
            class="code"
            formControlName="next"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
          />
          <sq-field-error [control]="codeForm.controls.next" [submitted]="submitted()" />
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="submit" [disabled]="busy()">
          {{ 'profile.emailConfirm' | t }}
        </button>
      </form>
    }
  `,
})
export class EmailForm {
  private readonly auth = inject(Auth);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly done = output<void>();

  protected readonly currentEmail = this.auth.user()?.email ?? '';
  protected readonly askForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly codeForm = this.fb.group({ current: ['', code], next: ['', code] });
  protected readonly sent = signal(false);
  protected readonly newEmail = signal('');
  /** Each code works once: a retry after a typo in one does not replay the other. */
  protected readonly okCurrent = signal(false);
  protected readonly okNew = signal(false);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected async send(): Promise<void> {
    this.submitted.set(true);
    if (this.askForm.invalid) {
      return;
    }
    const { email, password } = this.askForm.getRawValue();
    await this.run(async () => {
      await this.auth.checkPassword(password);
      await this.auth.changeEmail(email.trim());
      this.newEmail.set(email.trim());
      this.submitted.set(false);
      this.sent.set(true);
    });
  }

  protected async confirm(): Promise<void> {
    this.submitted.set(true);
    const { current, next } = this.codeForm.controls;
    if ((!this.okCurrent() && current.invalid) || (!this.okNew() && next.invalid)) {
      return;
    }
    await this.run(async () => {
      if (!this.okCurrent()) {
        await this.auth.confirmEmailChange(this.currentEmail, current.value.trim());
        this.okCurrent.set(true);
      }
      if (!this.okNew()) {
        await this.auth.confirmEmailChange(this.newEmail(), next.value.trim());
        this.okNew.set(true);
      }
      this.done.emit();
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
