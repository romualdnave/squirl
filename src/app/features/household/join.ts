import { Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { Onboarding } from '../../core/onboarding';
import { InviteBanner } from './invite-banner';

/** Where an invitation link leads: #/join/acorn-maple-417. */
@Component({
  selector: 'sq-join',
  imports: [RouterLink, TranslatePipe, InviteBanner],
  template: `
    <h1>{{ 'start.join' | t }}</h1>
    <sq-invite-banner [code]="code()" (checked)="valid.set($event)" />
    @if (valid()) {
      @if (signedIn()) {
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="button" (click)="join()" [disabled]="busy()">
          {{ 'invite.join' | t }}
        </button>
      } @else {
        <a class="btn primary" routerLink="/signup" [queryParams]="{ invite: code() }">{{
          'invite.createAccount' | t
        }}</a>
        <a class="btn secondary" routerLink="/signin" [queryParams]="{ invite: code() }">{{
          'invite.haveAccount' | t
        }}</a>
      }
    } @else if (valid() === false) {
      <a class="btn secondary" [routerLink]="signedIn() ? '/start' : '/signin'">{{
        'start.continue' | t
      }}</a>
    }
  `,
})
export class Join implements OnInit {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);

  /** Route parameter. */
  readonly code = input.required<string>();

  protected readonly valid = signal<boolean | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly signedIn = () => this.auth.session() !== null;

  async ngOnInit(): Promise<void> {
    await this.auth.whenReady();
    if (!this.auth.session()) {
      // Kept for after the sign-up, whichever way it goes.
      pendingInvite.set(this.code());
    } else if (await this.households.get()) {
      this.error.set('error.alreadyMember');
    }
  }

  async join(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.join(this.code(), this.onboarding.displayName());
      pendingInvite.clear();
      await this.router.navigateByUrl('/home');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
