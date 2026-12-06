import { Component, OnDestroy, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { readInviteCode } from '../../core/invite-code';
import { Onboarding } from '../../core/onboarding';

/** First launch without a household: create one or join one. */
@Component({
  selector: 'sq-start',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe],
  template: `
    <h1>{{ 'start.title' | t: { name: onboarding.displayName() } }}</h1>
    @if (onboarding.notice(); as notice) {
      <p
        class="banner"
        [class.warn]="notice.tone === 'warn'"
        [attr.role]="notice.tone === 'warn' ? 'alert' : 'status'"
        data-testid="start-notice"
      >
        {{ notice.key | t: notice.params }}
      </p>
    }
    <p class="muted">{{ 'start.body' | t }}</p>
    <a class="btn primary" routerLink="/create">{{ 'start.create' | t }}</a>

    <form class="card join" [formGroup]="form" (ngSubmit)="join()" novalidate>
      <h2>{{ 'start.join' | t }}</h2>
      <label for="invite">{{ 'field.inviteCode' | t }}</label>
      <input id="invite" formControlName="code" autocomplete="off" autocapitalize="off" />
      <p class="hint">{{ 'start.joinHint' | t }}</p>
      @if (invalid()) {
        <p class="form-error" role="alert">{{ 'error.inviteCodeFormat' | t }}</p>
      }
      <button class="btn secondary" type="submit">{{ 'start.continue' | t }}</button>
    </form>
  `,
  styles: `
    .join {
      margin-top: 24px;
      padding: 16px;
    }
    .join h2 {
      font-size: 18px;
      margin: 0 0 8px;
    }
  `,
})
export class Start implements OnDestroy {
  protected readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);

  protected readonly form = inject(NonNullableFormBuilder).group({
    code: ['', [Validators.required]],
  });
  protected readonly invalid = signal(false);

  async join(): Promise<void> {
    const code = readInviteCode(this.form.getRawValue().code);
    this.invalid.set(!code);
    if (code) {
      await this.router.navigate(['/join', code]);
    }
  }

  ngOnDestroy(): void {
    this.onboarding.notice.set(null);
  }
}
