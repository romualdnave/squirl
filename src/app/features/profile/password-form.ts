import { Component, inject, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { FieldError } from '../../ui/field-error';

/** A new password, after the current one. */
@Component({
  selector: 'sq-password-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="profile-current">{{ 'field.currentPassword' | t }}</label>
      <input
        id="profile-current"
        type="password"
        formControlName="current"
        autocomplete="current-password"
      />
      <sq-field-error [control]="form.controls.current" [submitted]="submitted()" />
      <label for="profile-new">{{ 'field.newPassword' | t }}</label>
      <input id="profile-new" type="password" formControlName="next" autocomplete="new-password" />
      <p class="hint">{{ 'field.passwordHint' | t }}</p>
      <sq-field-error [control]="form.controls.next" [submitted]="submitted()" />
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'profile.save' | t }}
      </button>
    </form>
  `,
})
export class PasswordForm {
  private readonly auth = inject(Auth);

  readonly done = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    current: ['', Validators.required],
    next: ['', [Validators.required, Validators.minLength(8)]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) {
      return;
    }
    const { current, next } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.checkPassword(current);
      await this.auth.changePassword(next);
      this.done.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
