import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { FieldError } from '../../ui/field-error';

/** The first name shown in the household. */
@Component({
  selector: 'sq-name-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <p class="muted">{{ 'profile.nameHint' | t }}</p>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="profile-name">{{ 'field.name' | t }}</label>
      <input id="profile-name" formControlName="name" autocomplete="given-name" maxlength="40" />
      <sq-field-error [control]="form.controls.name" [submitted]="submitted()" />
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'profile.save' | t }}
      </button>
    </form>
  `,
})
export class NameForm implements OnInit {
  readonly current = input.required<string>();
  /** Saves the name; rejects with a Supabase error. */
  readonly save = input.required<(name: string) => Promise<void>>();
  readonly done = output<void>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/)]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  ngOnInit(): void {
    this.form.setValue({ name: this.current() });
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    const name = this.form.getRawValue().name.trim();
    if (this.form.invalid || !name) {
      return;
    }
    if (name === this.current()) {
      this.done.emit();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.save()(name);
      this.done.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
