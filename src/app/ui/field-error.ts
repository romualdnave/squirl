import { Component, computed, effect, input, signal } from '@angular/core';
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

  /** Bumped by every event of the control: form controls are not signals. */
  private readonly changes = signal(0);

  constructor() {
    // Without this, a message would stay when the field is fixed or reset
    // from elsewhere: the component is only checked when its inputs change.
    effect((onCleanup) => {
      const subscription = this.control().events.subscribe(() => this.changes.update((n) => n + 1));
      onCleanup(() => subscription.unsubscribe());
    });
  }

  protected readonly key = computed<MessageKey | null>(() => {
    this.changes();
    const control = this.control();
    if (!control.invalid || !(control.touched || this.submitted())) {
      return null;
    }
    const errors = control.errors ?? {};
    if (errors['required']) return 'error.required';
    if (errors['email']) return 'error.email';
    if (errors['minlength']) return 'error.minLength';
    if (errors['pattern']) return 'error.code';
    if (errors['categoryTaken']) return 'error.categoryExists';
    if (errors['amount']) return 'error.amount';
    return 'error.generic';
  });

  protected readonly params = computed<Record<string, number> | undefined>(() => {
    this.changes();
    const min = this.control().errors?.['minlength']?.requiredLength;
    return min ? { min } : undefined;
  });
}
