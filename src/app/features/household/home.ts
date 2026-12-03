import { Component, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Onboarding } from '../../core/onboarding';

/** The household home. Months will live here. */
@Component({
  selector: 'sq-home',
  imports: [TranslatePipe],
  template: `
    @if (household(); as household) {
      <h1 data-testid="household-name">{{ household.name }}</h1>
      <p class="muted">{{ 'home.hello' | t: { name: me()?.displayName ?? '' } }}</p>

      <section class="card block">
        <h2>{{ 'home.members' | t }}</h2>
        <ul class="members" data-testid="members">
          @for (member of household.members; track member.userId) {
            <li>
              <span class="avatar">{{ member.displayName.charAt(0) }}</span>
              {{ member.displayName }}
              @if (member.userId === me()?.userId) {
                <span class="muted">({{ 'home.you' | t }})</span>
              }
            </li>
          }
        </ul>
      </section>

      @if (household.members.length < 2) {
        <section class="card block">
          <h2>{{ 'home.inviteTitle' | t }}</h2>
          @if (code(); as code) {
            <p class="muted">{{ 'home.inviteBody' | t }}</p>
            <p class="invite-link" data-testid="invite-link">{{ link() }}</p>
            <p class="muted" data-testid="invite-code">{{ 'home.inviteCode' | t: { code } }}</p>
            <button class="btn secondary" type="button" (click)="copy()">
              {{ (copied() ? 'home.inviteCopied' : 'home.inviteCopy') | t }}
            </button>
          } @else {
            <button class="btn primary" type="button" (click)="invite()" [disabled]="busy()">
              {{ 'home.inviteCreate' | t }}
            </button>
          }
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
        </section>
      }

      <p class="muted">{{ 'home.monthsSoon' | t }}</p>
      <button class="btn link" type="button" (click)="onboarding.signOut()">
        {{ 'home.signOut' | t }}
      </button>
    }
  `,
  styles: `
    .block {
      padding: 16px;
      margin: 16px 0;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 10px;
    }
    .members {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 8px;
    }
    .members li {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--pen-soft);
      color: var(--pen-dark);
      font-weight: 700;
    }
    .invite-link {
      overflow-wrap: anywhere;
      font-weight: 600;
    }
  `,
})
export class Home {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly document = inject(DOCUMENT);
  protected readonly onboarding = inject(Onboarding);

  protected readonly household = this.households.current;
  protected readonly me = computed(() =>
    this.household()?.members.find((m) => m.userId === this.auth.user()?.id),
  );
  protected readonly code = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected readonly link = computed(() => {
    const location = this.document.location;
    return `${location.origin}${location.pathname}#/join/${this.code()}`;
  });

  async invite(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.code.set(await this.households.createInvite());
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  async copy(): Promise<void> {
    await this.document.defaultView?.navigator.clipboard?.writeText(this.link()).catch(() => {});
    this.copied.set(true);
  }
}
