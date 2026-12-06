import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Onboarding } from '../../core/onboarding';
import { FieldError } from '../../ui/field-error';

@Component({
  selector: 'sq-create',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError],
  template: `
    <h1>{{ 'create.title' | t }}</h1>
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="name">{{ 'field.householdName' | t }}</label>
      <input id="name" formControlName="name" />
      <sq-field-error [control]="form.controls.name" [submitted]="submitted()" />

      <p class="label">{{ 'create.categoriesTitle' | t }}</p>
      <ul class="chips">
        @for (category of categories; track category) {
          <li>{{ category }}</li>
        }
      </ul>
      <p class="hint">{{ 'create.categoriesHint' | t }}</p>

      <p class="label">{{ 'create.partnerTitle' | t }}</p>
      <label for="partner">{{ 'create.partnerName' | t }}</label>
      <input id="partner" formControlName="partner" maxlength="40" autocomplete="off" />
      <p class="hint">{{ 'create.partnerHint' | t }}</p>

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'create.submit' | t }}
      </button>
      <a class="btn link" routerLink="/start">{{ 'create.cancel' | t }}</a>
    </form>
  `,
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 0;
      margin: 6px 0;
      list-style: none;
    }
    .chips li {
      background: var(--pen-soft);
      color: var(--pen-dark);
      border-radius: 99px;
      padding: 4px 12px;
      font-size: 14px;
      font-weight: 600;
    }
  `,
})
export class Create {
  private readonly households = inject(Households);
  private readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);

  protected readonly categories = this.i18n.t('create.categories').split('|');
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      this.i18n.t('create.defaultName', { name: this.onboarding.displayName() }),
      [Validators.required],
    ],
    partner: [''],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.create(
        this.form.getRawValue().name.trim(),
        this.onboarding.displayName(),
        this.categories,
        this.form.getRawValue().partner,
      );
      await this.router.navigateByUrl('/home');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
