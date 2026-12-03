import { Component, input } from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { TranslatePipe } from '../core/i18n/i18n';
import { MessageKey } from '../core/i18n/messages';

/** The first validation error of a control, once the user has left it or submitted. */
@Component({
  selector: 'sq-field-error',
  imports: [TranslatePipe],
  template: `
    @if (key(); as key) {
      <p class="field-error" role="alert">{{ key | t: params() }}</p>
    }
  `,
})
export class FieldError {
  readonly control = input.required<AbstractControl>();
  readonly submitted = input(false);

  // Plain methods, not computed signals: form controls are not signals, and the
  // template is checked again after every event of the form.
  protected key(): MessageKey | null {
    const control = this.control();
    if (!control.invalid || !(control.touched || this.submitted())) {
      return null;
    }
    const errors = control.errors ?? {};
    if (errors['required']) return 'error.required';
    if (errors['email']) return 'error.email';
    if (errors['minlength']) return 'error.minLength';
    if (errors['pattern']) return 'error.code';
    if (errors['amount']) return 'error.amount';
    return 'error.generic';
  }

  protected params(): Record<string, number> | undefined {
    const min = this.control().errors?.['minlength']?.requiredLength;
    return min ? { min } : undefined;
  }
}
