import { Component, OnInit, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { accountDraft } from '../../core/account-draft';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { FieldError } from '../../ui/field-error';
import { InviteBanner } from '../household/invite-banner';
import { InvitePreview } from '../../core/households';

@Component({
  selector: 'sq-signup',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, FieldError, InviteBanner],
  template: `
    <h1>{{ 'signup.title' | t }}</h1>
    @if (invite()) {
      <sq-invite-banner [code]="invite()!" (loaded)="prefill($event)" />
    }
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="name">{{ 'field.name' | t }}</label>
      <input id="name" formControlName="name" autocomplete="given-name" />
      <sq-field-error [control]="form.controls.name" [submitted]="submitted()" />
      @if (prefilledBy(); as inviter) {
        <p class="hint">{{ 'invite.namePrefilled' | t: { name: inviter } }}</p>
      }

      <label for="email">{{ 'field.email' | t }}</label>
      <input id="email" type="email" formControlName="email" autocomplete="email" />
      <sq-field-error [control]="form.controls.email" [submitted]="submitted()" />

      <label for="password">{{ 'field.password' | t }}</label>
      <input id="password" type="password" formControlName="password" autocomplete="new-password" />
      <p class="hint">{{ 'field.passwordHint' | t }}</p>
      <sq-field-error [control]="form.controls.password" [submitted]="submitted()" />

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ 'signup.submit' | t }}
      </button>
    </form>
    <p class="switch">
      {{ 'signup.hasAccount' | t }}
      <a routerLink="/signin" [queryParams]="invite() ? { invite: invite() } : {}">{{
        'signup.toSignin' | t
      }}</a>
    </p>
  `,
})
export class SignUp implements OnInit {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  /** Query parameter: the invitation that led here. */
  readonly invite = input<string>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });
  /** Who chose the prefilled first name, if it was prefilled. */
  protected readonly prefilledBy = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  /** Back from the code screen to correct the address: the form as it was. */
  ngOnInit(): void {
    const draft = accountDraft.take('signup');
    if (draft) {
      this.form.setValue({ name: draft.name, email: draft.email, password: draft.password });
    }
  }

  /** The planned member's first name, unless one is typed already. */
  protected prefill(preview: InvitePreview | null): void {
    if (preview?.plannedName && !this.form.controls.name.value.trim()) {
      this.form.controls.name.setValue(preview.plannedName);
      this.prefilledBy.set(preview.inviterName || null);
    }
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const { name, email, password } = this.form.getRawValue();
    const invite = this.invite() ?? pendingInvite.get();
    if (invite) {
      pendingInvite.set(invite);
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.signUp(email.trim(), password, name.trim(), invite);
      accountDraft.set({ from: 'signup', name, email: email.trim(), password });
      await this.router.navigate(['/verify'], { queryParams: { email: email.trim() } });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
