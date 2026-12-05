import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { monthName } from '../../budget/month-key';
import { Households, InvitePreview } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { Onboarding } from '../../core/onboarding';
import { InviteBanner } from './invite-banner';

/** Where an invitation link leads: #/join/acorn-maple-417. */
@Component({
  selector: 'sq-join',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, InviteBanner],
  template: `
    <h1>{{ 'start.join' | t }}</h1>
    <sq-invite-banner [code]="code()" (loaded)="loaded($event)" (checked)="valid.set($event)" />
    @if (valid()) {
      @if (preview()?.plannedName) {
        <section class="card ready" data-testid="place-ready">
          <h2>{{ 'invite.readyTitle' | t }}</h2>
          @if (monthsText(); as text) {
            <p>{{ text }}</p>
          }
          @if (incomesText(); as text) {
            <p>{{ text }}</p>
          }
        </section>
      }
      @if (signedIn()) {
        <label for="join-name">{{ 'invite.name' | t }}</label>
        <input id="join-name" [formControl]="name" maxlength="40" autocomplete="given-name" />
        @if (preview()?.plannedName) {
          <p class="hint">{{ 'invite.namePrefilled' | t: { name: preview()!.inviterName } }}</p>
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="button" (click)="join()" [disabled]="busy()">
          {{ 'invite.join' | t }}
        </button>
        <a class="btn link" routerLink="/start">{{ 'invite.cancel' | t }}</a>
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
  styles: `
    .ready {
      padding: 14px 16px;
      margin: 12px 0 16px;
    }
    .ready h2 {
      font-size: 17px;
      margin: 0 0 6px;
    }
    .ready p {
      margin: 4px 0 0;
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

  private readonly i18n = inject(I18n);

  protected readonly valid = signal<boolean | null>(null);
  protected readonly preview = signal<InvitePreview | null>(null);
  /** The first name to join with: the planned member's, or the account's. */
  protected readonly name = new FormControl('', { nonNullable: true });
  protected readonly monthsText = computed(() => {
    const p = this.preview();
    if (!p?.firstMonth || !p.lastMonth) return '';
    return p.months === 1
      ? this.i18n.t('invite.readyMonth', { month: this.month(p.firstMonth) })
      : this.i18n.t('invite.readyMonths', {
          count: p.months,
          from: this.month(p.firstMonth),
          to: this.month(p.lastMonth),
        });
  });
  protected readonly incomesText = computed(() => {
    const p = this.preview();
    if (!p?.incomeFirst || !p.incomeLast) return '';
    return p.incomeFirst === p.incomeLast
      ? this.i18n.t('invite.readyIncome', { month: this.month(p.incomeFirst) })
      : this.i18n.t('invite.readyIncomes', {
          from: this.month(p.incomeFirst),
          to: this.month(p.incomeLast),
        });
  });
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

  protected loaded(preview: InvitePreview | null): void {
    this.preview.set(preview);
    if (!this.name.value.trim()) {
      this.name.setValue(preview?.plannedName || this.onboarding.displayName());
    }
  }

  private month(key: string): string {
    return monthName(key, this.i18n.locale(), true);
  }

  async join(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.join(
        this.code(),
        this.name.value.trim() || this.onboarding.displayName(),
      );
      pendingInvite.clear();
      await this.router.navigateByUrl('/home');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
