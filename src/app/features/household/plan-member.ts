import { Component, OnInit, inject, output, signal } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { FieldError } from '../../ui/field-error';

/** Required, spaces alone not counting. */
function notBlank(control: AbstractControl<string>) {
  return control.value.trim() ? null : { required: true };
}

/** Declares the second member by first name, renames them or removes the place. */
@Component({
  selector: 'sq-plan-member',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <label for="planned-name">{{ 'field.name' | t }}</label>
      <input id="planned-name" formControlName="name" maxlength="40" autocomplete="off" />
      <sq-field-error [control]="form.controls.name" [submitted]="submitted()" />
      <p class="hint">{{ 'plan.hint' | t }}</p>
      <p class="hint">{{ 'plan.takeover' | t }}</p>
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'plan.submit' | t }}
      </button>
      @if (planned(); as planned) {
        <button class="btn link danger" type="button" (click)="remove()" [disabled]="busy()">
          {{ 'plan.remove' | t }}
        </button>
        <p class="hint">{{ 'plan.removeHint' | t: { name: planned.displayName } }}</p>
      }
    </form>
  `,
})
export class PlanMember implements OnInit {
  private readonly households = inject(Households);

  /** Once the place is saved or removed. */
  readonly done = output<void>();

  protected readonly planned = () => this.households.current()?.planned ?? null;
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [notBlank]],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  ngOnInit(): void {
    this.form.setValue({ name: this.planned()?.displayName ?? '' });
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    await this.run(() => this.households.plan(this.form.getRawValue().name));
  }

  async remove(): Promise<void> {
    await this.run(() => this.households.unplan());
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.done.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
