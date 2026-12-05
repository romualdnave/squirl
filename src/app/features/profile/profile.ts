import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { monthName } from '../../budget/month-key';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { latestRelease } from '../../core/changelog';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Onboarding } from '../../core/onboarding';
import { ProfileReturn } from '../../core/profile-return';
import { Push, PushState } from '../../core/push';
import { WhatsNew } from '../../core/whats-new';
import { LangSwitch } from '../../ui/lang-switch';
import { Sheet } from '../../ui/sheet';
import { EmailForm } from './email-form';
import { NameForm } from './name-form';
import { PasswordForm } from './password-form';

type Panel = 'name' | 'email' | 'password' | 'leave';

const pushStateKeys: Record<PushState, MessageKey> = {
  on: 'notif.stateOn',
  off: 'notif.stateOff',
  denied: 'notif.stateDenied',
  install: 'notif.stateInstall',
  unsupported: 'notif.stateUnsupported',
};

/**
 * The account: first name, address, password, language; sign out or leave the
 * household. Without a household, only what belongs to the account is shown.
 */
@Component({
  selector: 'sq-profile',
  imports: [RouterLink, TranslatePipe, Sheet, LangSwitch, NameForm, EmailForm, PasswordForm],
  template: `
    <nav class="topbar">
      <a [routerLink]="back().link" class="back" data-testid="profile-back">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {{ back().label }}
      </a>
    </nav>

    <div class="who">
      <span class="big-avatar" aria-hidden="true">{{ initial() }}</span>
      <h1 data-testid="profile-name">{{ name() }}</h1>
      @if (household(); as household) {
        <p class="muted" data-testid="profile-household">{{ household.name }}</p>
      }
    </div>
    @if (done(); as done) {
      <p class="done" role="status">{{ done | t }}</p>
    }

    <ul class="card rows">
      <li>
        <span class="text">
          <span class="key">{{ 'field.name' | t }}</span>
          <span class="value">{{ name() }}</span>
        </span>
        <button
          class="edit"
          type="button"
          (click)="open('name')"
          [attr.aria-label]="('profile.edit' | t) + ' : ' + ('field.name' | t)"
        >
          {{ 'profile.edit' | t }}
        </button>
      </li>
      <li>
        <span class="text">
          <span class="key">{{ 'field.email' | t }}</span>
          <span class="value" data-testid="profile-email">{{ email() }}</span>
        </span>
        <button
          class="edit"
          type="button"
          (click)="open('email')"
          [attr.aria-label]="('profile.edit' | t) + ' : ' + ('field.email' | t)"
        >
          {{ 'profile.edit' | t }}
        </button>
      </li>
      <li>
        <span class="text">
          <span class="key">{{ 'field.password' | t }}</span>
          <span class="value" aria-hidden="true">••••••••</span>
        </span>
        <button
          class="edit"
          type="button"
          (click)="open('password')"
          [attr.aria-label]="('profile.edit' | t) + ' : ' + ('field.password' | t)"
        >
          {{ 'profile.edit' | t }}
        </button>
      </li>
      <li>
        <span class="text">
          <span class="key">{{ 'app.language' | t }}</span>
        </span>
        <sq-lang-switch />
      </li>
    </ul>

    <ul class="card rows actions">
      @if (household()) {
        <li>
          <a routerLink="/categories" class="row-link" data-testid="categories-link">
            {{ 'categories.open' | t }}
          </a>
        </li>
        <li>
          <a routerLink="/notifications" class="row-link" data-testid="notifications-link">
            {{ 'notif.title' | t }}
            <span class="muted version" data-testid="push-state">{{ pushStateKey() | t }}</span>
          </a>
        </li>
      }
      <li>
        <a routerLink="/whats-new" class="row-link">
          {{ 'notes.title' | t }}
          @if (notes.unread()) {
            <span class="dot" [attr.aria-label]="'notes.unread' | t"></span>
          }
          <span class="muted version">{{ version }}</span>
        </a>
      </li>
    </ul>

    <ul class="card rows actions">
      <li>
        <button type="button" (click)="onboarding.signOut()">{{ 'home.signOut' | t }}</button>
      </li>
      @if (household()) {
        <li>
          <button type="button" class="danger" (click)="open('leave')">
            {{ 'profile.leave' | t }}
          </button>
        </li>
      }
    </ul>

    @switch (panel()) {
      @case ('name') {
        <sq-sheet [heading]="'profile.nameTitle' | t" (closed)="close()">
          <sq-name-form [current]="name()" [save]="rename" (done)="close()" />
        </sq-sheet>
      }
      @case ('email') {
        <sq-sheet [heading]="'profile.emailTitle' | t" (closed)="close()">
          <sq-email-form (done)="close('profile.emailDone')" />
        </sq-sheet>
      }
      @case ('password') {
        <sq-sheet [heading]="'profile.passwordTitle' | t" (closed)="close()">
          <sq-password-form (done)="close('profile.passwordDone')" />
        </sq-sheet>
      }
      @case ('leave') {
        <sq-sheet
          [heading]="'profile.leaveTitle' | t: { household: household()?.name ?? '' }"
          (closed)="close()"
        >
          <p>
            @if (other(); as other) {
              {{ 'profile.leaveShared' | t: { other: other.displayName } }}
            } @else {
              {{ 'profile.leaveLast' | t }}
            }
          </p>
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
          <button
            class="btn primary danger-fill"
            type="button"
            (click)="leave()"
            [disabled]="busy()"
          >
            {{ (other() ? 'profile.leaveConfirm' : 'profile.deleteConfirm') | t }}
          </button>
          <button class="btn link" type="button" (click)="close()">
            {{ 'profile.cancel' | t }}
          </button>
        </sq-sheet>
      }
    }
  `,
  styles: `
    .who {
      text-align: center;
      margin: 8px 0 20px;
    }
    .big-avatar {
      display: inline-grid;
      place-items: center;
      width: 72px;
      height: 72px;
      border-radius: 50%;
      background: var(--pen);
      color: var(--paper);
      font: 800 30px var(--font-title);
    }
    h1 {
      margin: 10px 0 2px;
    }
    .who p {
      margin: 0;
    }
    .done {
      text-align: center;
      color: var(--pen-dark);
      font-weight: 600;
    }
    .rows {
      margin-bottom: 16px;
    }
    .rows li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 56px;
      padding: 8px 16px;
    }
    .text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .key {
      font-size: 13px;
      color: var(--muted);
    }
    .value {
      overflow-wrap: anywhere;
    }
    .edit {
      flex: none;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 15px var(--font-text);
      cursor: pointer;
    }
    .actions li {
      padding: 0;
    }
    .actions button {
      width: 100%;
      min-height: 52px;
      padding: 0 16px;
      border: 0;
      background: none;
      color: var(--ink);
      font: 600 16px var(--font-text);
      text-align: left;
      cursor: pointer;
    }
    .row-link {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 52px;
      padding: 0 16px;
      color: var(--ink);
      font-weight: 600;
      text-decoration: none;
    }
    .row-link .version {
      margin-left: auto;
      font-weight: 400;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--danger);
    }
    .actions .danger {
      color: var(--danger);
    }
    .danger-fill {
      background: var(--danger);
    }
    .danger-fill:hover {
      background: var(--danger);
    }
  `,
})
export class Profile {
  private readonly auth = inject(Auth);
  private readonly push = inject(Push);
  protected readonly pushStateKey = computed(() => pushStateKeys[this.push.state()]);
  private readonly households = inject(Households);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly returnTo = inject(ProfileReturn);
  protected readonly onboarding = inject(Onboarding);
  protected readonly notes = inject(WhatsNew);
  protected readonly version = latestRelease;

  protected readonly household = this.households.current;
  protected readonly me = computed(() =>
    this.household()?.members.find((m) => m.userId === this.auth.user()?.id),
  );
  protected readonly other = computed(
    () => this.household()?.members.find((m) => m.userId !== this.auth.user()?.id) ?? null,
  );
  protected readonly name = computed(() => this.me()?.displayName ?? this.auth.name());
  protected readonly initial = computed(() => this.name().charAt(0).toUpperCase());
  protected readonly email = computed(() => this.auth.user()?.email ?? '');

  /** Back to the screen the profile was opened from, named after it; else home. */
  protected readonly back = computed(() => {
    const url = this.returnTo.url();
    const label = url ? this.screenName(url.split(/[?#]/)[0]) : null;
    if (url && label) {
      return { link: this.router.parseUrl(url), label };
    }
    return this.household()
      ? { link: this.router.parseUrl('/home'), label: this.i18n.t('month.back') }
      : { link: this.router.parseUrl('/start'), label: this.i18n.t('profile.backHome') };
  });

  protected readonly panel = signal<Panel | null>(null);
  protected readonly done = signal<MessageKey | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  /** The new first name goes to the household, if any, and to the account. */
  protected readonly rename = async (name: string): Promise<void> => {
    if (!this.household()) {
      await this.auth.updateMetadata({ name });
      return;
    }
    await this.households.rename(this.auth.user()!.id, name);
    await this.auth.updateMetadata({ name }).catch(() => undefined);
  };

  constructor() {
    void this.push.refresh();
  }

  /** The name a back link gives a screen, as its own back links and titles do. */
  private screenName(path: string): string | null {
    const names: Record<string, MessageKey> = {
      '/start': 'profile.backHome',
      '/home': 'month.back',
      '/create': 'create.title',
      '/treasury': 'treasury.title',
    };
    if (names[path]) {
      return this.i18n.t(names[path]);
    }
    if (path.startsWith('/join/')) {
      return this.i18n.t('start.join');
    }
    const month = /^\/month\/([^/]+)(\/split)?$/.exec(path);
    if (month) {
      return month[2] ? this.i18n.t('split.title') : monthName(month[1], this.i18n.locale());
    }
    return null;
  }

  protected open(panel: Panel): void {
    this.done.set(null);
    this.error.set(null);
    this.panel.set(panel);
  }

  protected close(done: MessageKey | null = null): void {
    this.panel.set(null);
    this.done.set(done);
  }

  protected async leave(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.leave();
      await this.router.navigateByUrl('/start');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
