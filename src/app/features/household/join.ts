import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { monthName } from '../../budget/month-key';
import { Households, InvitePreview } from '../../core/households';
import { I18n, TranslatePipe, elidesBefore } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { pendingInvite } from '../../core/invite-code';
import { Notice, Onboarding } from '../../core/onboarding';
import { Sheet } from '../../ui/sheet';
import { InviteBanner } from './invite-banner';

/**
 * Where an invitation link leads: #/join/acorn-maple-fern-oak-ivy-4172.
 * Signed out, it leads to creating an account or signing in; signed in, the
 * person confirms before joining. Either way they can decline it.
 */
@Component({
  selector: 'sq-join',
  imports: [ReactiveFormsModule, RouterLink, TranslatePipe, InviteBanner, Sheet],
  template: `
    <h1>{{ 'start.join' | t }}</h1>
    <sq-invite-banner [code]="code()" (loaded)="loaded($event)" (checked)="checked($event)" />
    @if (valid()) {
      <!-- Only with something to say: a household with no month nor income yet has nothing. -->
      @if (preview()?.plannedName && (monthsText() || incomesText())) {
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
        @if (prefilled()) {
          <p class="hint">{{ 'invite.namePrefilled' | t: { name: preview()!.inviterName } }}</p>
        }
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button class="btn primary" type="button" (click)="join()" [disabled]="busy()">
          {{ 'invite.join' | t }}
        </button>
        @if (fromLink()) {
          <button class="btn link" type="button" (click)="declining.set(true)">
            {{ 'invite.decline' | t }}
          </button>
        } @else {
          <a class="btn link" routerLink="/start">{{ 'invite.cancel' | t }}</a>
        }
      } @else {
        <a class="btn primary" routerLink="/signup" [queryParams]="{ invite: code() }">{{
          'invite.createAccount' | t
        }}</a>
        <a class="btn secondary" routerLink="/signin" [queryParams]="{ invite: code() }">{{
          'invite.haveAccount' | t
        }}</a>
        <button class="btn link decline" type="button" (click)="declining.set(true)">
          {{ 'invite.decline' | t }}
        </button>
      }
    } @else if (valid() === false) {
      <a class="btn secondary" [routerLink]="signedIn() ? '/start' : '/signin'">{{
        'start.continue' | t
      }}</a>
    }

    @if (declining()) {
      <sq-sheet [heading]="'invite.declineTitle' | t" (closed)="declining.set(false)">
        <p>
          @if (signedIn()) {
            {{ 'invite.declineBodySignedIn' | t: { household: preview()?.householdName ?? '' } }}
          } @else if (preview()?.inviterName) {
            {{ 'invite.declineBody' | t: { inviter: preview()!.inviterName } }}
          } @else {
            {{ 'invite.declineBodyNoName' | t }}
          }
        </p>
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <button
          class="btn primary danger-fill"
          type="button"
          (click)="decline()"
          [disabled]="busy()"
        >
          {{ 'invite.declineConfirm' | t }}
        </button>
        <button class="btn link" type="button" (click)="declining.set(false)">
          {{ 'invite.cancel' | t }}
        </button>
      </sq-sheet>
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
    .decline {
      margin-top: 12px;
    }
    .danger-fill,
    .danger-fill:hover {
      background: var(--danger);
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
  /** Opened from the invitation met before signing in, not from a code typed on the start screen. */
  protected readonly fromLink = signal(false);
  protected readonly declining = signal(false);
  /** The first name field holds the one the inviter planned. */
  protected readonly prefilled = signal(false);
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
    } else {
      this.fromLink.set(this.onboarding.pendingCode() === this.code());
      if (await this.households.get()) {
        this.error.set('error.alreadyMember');
      }
    }
  }

  protected loaded(preview: InvitePreview | null): void {
    this.preview.set(preview);
    if (!this.name.value.trim()) {
      // Met before signing up, the planned first name was offered at sign-up already.
      const chosen = this.onboarding.pendingCode() === this.code() ? this.auth.name() : '';
      const name = chosen || preview?.plannedName || this.onboarding.displayName();
      this.name.setValue(name);
      this.prefilled.set(!!preview?.plannedName && name === preview.plannedName);
    }
  }

  protected checked(valid: boolean): void {
    this.valid.set(valid);
    // An invitation met before signing in that no longer works is not offered again.
    if (!valid && this.signedIn() && this.onboarding.pendingCode() === this.code()) {
      void this.onboarding.forgetInvite();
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
      await this.onboarding.forgetInvite();
      await this.router.navigateByUrl('/home');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  async decline(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.decline(this.code());
      if (this.signedIn()) {
        await this.onboarding.forgetInvite();
        this.onboarding.notice.set(this.declinedNotice());
        await this.router.navigateByUrl('/start');
      } else {
        pendingInvite.clear();
        this.onboarding.notice.set({ key: 'invite.declined', tone: 'info' });
        await this.router.navigateByUrl('/signin');
      }
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** "Vous avez refusé l’invitation d’Alex." */
  private declinedNotice(): Notice {
    const name = this.preview()?.inviterName ?? '';
    if (!name) {
      return { key: 'invite.declinedNoName', tone: 'info' };
    }
    const elided = this.i18n.lang() === 'fr' && elidesBefore(name);
    return {
      key: elided ? 'invite.declinedByElided' : 'invite.declinedBy',
      params: { name },
      tone: 'info',
    };
  }
}
