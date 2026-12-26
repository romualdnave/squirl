import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households, Invite } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { liveLoad } from '../../core/live';
import { dayTime } from '../../ui/dates';
import { LoadError } from '../../ui/load-error';
import { Sheet } from '../../ui/sheet';
import { Skeleton } from '../../ui/skeleton';
import { NameForm } from '../profile/name-form';
import { PlanMember } from './plan-member';

type Panel = 'name' | 'plan' | 'leave' | 'cancel';

interface InviteNotice {
  key: MessageKey;
  params?: Record<string, string>;
}

/**
 * The household's settings: its name, its members (with the invitation and the
 * planned member), its categories, and leaving it.
 */
@Component({
  selector: 'sq-household-settings',
  imports: [RouterLink, TranslatePipe, Sheet, NameForm, PlanMember, Skeleton, LoadError],
  template: `
    @if (household(); as household) {
      <nav class="topbar">
        <a routerLink="/home" class="back">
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
          {{ 'month.back' | t }}
        </a>
      </nav>
      <h1>{{ 'settings.title' | t }}</h1>

      <p class="eyebrow section-label">{{ 'settings.name' | t }}</p>
      <ul class="card rows">
        <li>
          <span class="text">
            <span class="key">{{ 'field.householdName' | t }}</span>
            <span class="value" data-testid="settings-name">{{ household.name }}</span>
          </span>
          <button
            class="edit"
            type="button"
            (click)="open('name')"
            [attr.aria-label]="('profile.edit' | t) + ' : ' + ('field.householdName' | t)"
          >
            {{ 'profile.edit' | t }}
          </button>
        </li>
      </ul>

      <p class="eyebrow section-label">{{ 'settings.members' | t }}</p>
      <ul class="card rows" data-testid="members">
        @for (member of household.members; track member.userId) {
          <li>
            <span class="who">
              <span class="avatar" aria-hidden="true">{{ member.displayName.charAt(0) }}</span>
              {{ member.displayName }}
              @if (member.userId === myId()) {
                <span class="muted">({{ 'settings.you' | t }})</span>
              }
            </span>
          </li>
        }
        @if (planned(); as planned) {
          <li data-testid="planned-member">
            <span class="who">
              <span class="avatar planned" aria-hidden="true">{{
                planned.displayName.charAt(0)
              }}</span>
              <span class="text">
                {{ planned.displayName }}
                <small class="muted">{{ 'home.planned' | t }}</small>
              </span>
            </span>
            <button
              class="edit"
              type="button"
              (click)="open('plan')"
              [attr.aria-label]="'home.plannedEditOf' | t: { name: planned.displayName }"
            >
              {{ 'home.plannedEdit' | t }}
            </button>
          </li>
        }
      </ul>

      @if (household.members.length < 2 && !invitationRead()) {
        @if (inviteFailed(); as error) {
          <sq-load-error [error]="error" (retry)="loadInvitation()" />
        } @else {
          <sq-skeleton>
            <div class="card block">
              <i class="sk" style="width: 200px; height: 17px; margin: 2px 0 14px"></i>
              <i class="sk" style="width: 100%; height: 12px; margin: 6px 0 12px"></i>
              <i class="sk" style="width: 62%; height: 12px; margin-bottom: 22px"></i>
              <i class="sk" style="height: 50px; border-radius: 14px"></i>
            </div>
          </sq-skeleton>
        }
      } @else if (household.members.length < 2) {
        @if (!planned() && !invitation()) {
          <section class="card block" data-testid="duo-card">
            <h2>{{ 'home.duoTitle' | t }}</h2>
            @if (inviteNotice(); as notice) {
              <p class="invite-notice" role="status" data-testid="invite-notice">
                {{ notice.key | t: notice.params }}
              </p>
            }
            <p class="muted">{{ 'home.duoBody' | t }}</p>
            <button class="btn primary" type="button" (click)="open('plan')">
              {{ 'home.planPlace' | t }}
            </button>
            <button class="btn secondary" type="button" (click)="invite()" [disabled]="busy()">
              {{ 'home.inviteNow' | t }}
            </button>
            @if (error(); as error) {
              <p class="form-error" role="alert">{{ error | t }}</p>
            }
          </section>
        } @else {
          <section class="card block" data-testid="invite-card">
            <h2>
              @if (planned(); as planned) {
                {{ 'home.inviteNamed' | t: { name: planned.displayName } }}
              } @else {
                {{ 'home.inviteTitle' | t }}
              }
            </h2>
            @if (invitation(); as invitation) {
              <p class="muted">{{ 'home.inviteBody' | t }}</p>
              <p class="invite-link" data-testid="invite-link">{{ link() }}</p>
              <p class="muted" data-testid="invite-code">
                {{ 'home.inviteCode' | t: { code: invitation.code } }}
              </p>
              <div class="actions">
                <button class="btn secondary" type="button" (click)="copy()">
                  {{ (copied() ? 'home.inviteCopied' : 'home.inviteCopy') | t }}
                </button>
                @if (canShare) {
                  <button class="btn secondary" type="button" (click)="share()">
                    {{ 'home.inviteShare' | t }}
                  </button>
                }
              </div>
              <p class="hint" data-testid="invite-expiry">
                {{ 'home.inviteExpires' | t: { date: expiry() } }}
              </p>
              <p class="hint">{{ 'home.inviteCodeHint' | t }}</p>
              <div class="invite-actions">
                <button class="text-action" type="button" (click)="invite()" [disabled]="busy()">
                  {{ 'home.inviteNew' | t }}
                </button>
                <button class="text-action danger" type="button" (click)="open('cancel')">
                  {{ 'home.inviteCancel' | t }}
                </button>
              </div>
            } @else {
              @if (inviteNotice(); as notice) {
                <p class="invite-notice" role="status" data-testid="invite-notice">
                  {{ notice.key | t: notice.params }}
                </p>
              }
              <p class="muted">{{ 'home.inviteIntro' | t }}</p>
              @if (planned(); as planned) {
                <p class="muted">{{ 'home.plannedWaits' | t: { name: planned.displayName } }}</p>
              }
              <button class="btn primary" type="button" (click)="invite()" [disabled]="busy()">
                {{ 'home.inviteCreate' | t }}
              </button>
            }
            @if (!planned()) {
              <button class="btn link" type="button" (click)="open('plan')">
                {{ 'home.planPlace' | t }}
              </button>
            }
            @if (error(); as error) {
              <p class="form-error" role="alert">{{ error | t }}</p>
            }
          </section>
        }
      }

      <p class="eyebrow section-label">{{ 'settings.budget' | t }}</p>
      <ul class="card rows">
        <li class="link-row">
          <a routerLink="/categories" class="row-link" data-testid="categories-link">
            {{ 'categories.open' | t }}
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </a>
        </li>
      </ul>

      <ul class="card rows leave">
        <li class="link-row">
          <button type="button" class="danger" (click)="open('leave')">
            {{ 'settings.leave' | t }}
          </button>
        </li>
      </ul>

      @switch (panel()) {
        @case ('name') {
          <sq-sheet [heading]="'field.householdName' | t" (closed)="close()">
            <sq-name-form
              [current]="household.name"
              [save]="rename"
              label="field.householdName"
              hint="settings.nameHint"
              autocomplete="off"
              [maxLength]="80"
              (done)="close()"
            />
          </sq-sheet>
        }
        @case ('plan') {
          <sq-sheet
            [heading]="
              planned()
                ? ('plan.editTitle' | t: { name: planned()!.displayName })
                : ('plan.title' | t)
            "
            (closed)="close()"
          >
            <sq-plan-member (done)="close()" />
          </sq-sheet>
        }
        @case ('cancel') {
          <sq-sheet [heading]="'home.inviteCancel' | t" (closed)="close()">
            <p>{{ 'home.inviteCancelBody' | t }}</p>
            @if (error(); as error) {
              <p class="form-error" role="alert">{{ error | t }}</p>
            }
            <button
              class="btn primary danger-fill"
              type="button"
              (click)="cancelInvite()"
              [disabled]="busy()"
            >
              {{ 'home.inviteCancel' | t }}
            </button>
            <button class="btn link" type="button" (click)="close()">
              {{ 'home.inviteKeep' | t }}
            </button>
          </sq-sheet>
        }
        @case ('leave') {
          <sq-sheet
            [heading]="'settings.leaveTitle' | t: { household: household.name }"
            (closed)="close()"
          >
            <p>
              @if (other(); as other) {
                {{ 'settings.leaveShared' | t: { other: other.displayName } }}
              } @else {
                {{ 'settings.leaveLast' | t }}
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
              {{ (other() ? 'settings.leaveConfirm' : 'settings.deleteConfirm') | t }}
            </button>
            <button class="btn link" type="button" (click)="close()">
              {{ 'profile.cancel' | t }}
            </button>
          </sq-sheet>
        }
      }
    }
  `,
  styles: `
    h1 {
      margin-top: 8px;
    }
    .rows li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 56px;
      padding: 8px 16px;
    }
    .rows li.link-row {
      padding: 0;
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
      min-height: 44px;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 15px var(--font-text);
      cursor: pointer;
    }
    .who {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--pen-soft);
      color: var(--pen-dark);
      font-weight: 700;
    }
    .avatar.planned {
      box-sizing: border-box;
      background: none;
      border: 2px dashed var(--pen);
    }
    .block {
      padding: 16px;
      margin: 12px 0 0;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 10px;
    }
    .invite-link {
      overflow-wrap: anywhere;
      font-weight: 600;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .actions .btn {
      flex: 1;
    }
    .invite-actions {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      margin-top: 8px;
    }
    .text-action {
      min-height: 44px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--pen);
      font: 700 16px var(--font-text);
      cursor: pointer;
    }
    .text-action.danger {
      color: var(--danger);
    }
    .invite-notice {
      margin: 0 0 8px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--line-soft);
      font-size: 15px;
      font-weight: 600;
    }
    .row-link {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      min-height: 56px;
      padding: 0 16px;
      color: var(--ink);
      font-weight: 600;
      text-decoration: none;
    }
    .row-link svg {
      color: var(--muted);
    }
    .leave {
      margin-top: 24px;
    }
    .leave button {
      width: 100%;
      min-height: 56px;
      padding: 0 16px;
      border: 0;
      background: none;
      font: 600 16px var(--font-text);
      text-align: left;
      cursor: pointer;
    }
    .danger {
      color: var(--danger);
    }
    .danger-fill,
    .danger-fill:hover {
      background: var(--danger);
    }
  `,
})
export class HouseholdSettings implements OnInit {
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly document = inject(DOCUMENT);

  protected readonly household = this.households.current;
  protected readonly myId = computed(() => this.auth.user()?.id);
  /** The other member, once the household has its two members. */
  protected readonly other = computed(
    () => this.household()?.members.find((m) => m.userId !== this.myId()) ?? null,
  );
  protected readonly planned = computed(() => this.household()?.planned ?? null);

  protected readonly panel = signal<Panel | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  /** The valid invitation; it goes away by itself when it expires. */
  protected readonly invitation = signal<Invite | null>(null);
  /** Until then, the household may have an invitation to show. */
  protected readonly invitationRead = signal(false);
  protected readonly inviteFailed = signal<MessageKey | null>(null);
  protected readonly expiry = computed(() => {
    const invitation = this.invitation();
    return invitation ? dayTime(new Date(invitation.expiresAt), this.i18n.locale()) : '';
  });
  protected readonly canShare = typeof this.document.defaultView?.navigator.share === 'function';
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly copied = signal(false);
  /** The invitation was cancelled here, or declined by the invited person. */
  protected readonly inviteNotice = signal<InviteNotice | null>(null);

  protected readonly link = computed(() => {
    const location = this.document.location;
    return `${location.origin}${location.pathname}#/join/${this.invitation()?.code}`;
  });

  protected readonly rename = (name: string): Promise<void> =>
    this.households.renameHousehold(name);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.showInvitation(null));
  }

  async ngOnInit(): Promise<void> {
    await this.loadInvitation();
  }

  protected readonly loadInvitation = liveLoad(() => this.readInvitation());

  private async readInvitation(): Promise<void> {
    const alone = (this.household()?.members.length ?? 0) < 2;
    this.inviteFailed.set(null);
    let invitation: Invite | null = null;
    if (alone) {
      try {
        invitation = await this.households.invite();
      } catch (error) {
        // What was read earlier stays on screen.
        if (!this.invitationRead()) {
          this.inviteFailed.set(errorMessage(error));
        }
        return;
      }
    }
    if (invitation?.code !== this.invitation()?.code) {
      this.showInvitation(invitation);
    }
    if (!invitation && (this.household()?.members.length ?? 0) < 2) {
      const declined = await this.households.declinedAt().catch(() => null);
      if (declined) {
        this.inviteNotice.set({
          key: 'home.inviteDeclined',
          params: { date: dayTime(new Date(declined), this.i18n.locale()) },
        });
      }
    }
    this.invitationRead.set(true);
  }

  /** Shows the invitation until it expires. */
  private showInvitation(invitation: Invite | null): void {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
    this.invitation.set(invitation);
    this.copied.set(false);
    if (invitation) {
      const left = new Date(invitation.expiresAt).getTime() - Date.now();
      this.expiryTimer = setTimeout(() => this.showInvitation(null), Math.max(0, left));
    }
  }

  protected open(panel: Panel): void {
    this.error.set(null);
    this.panel.set(panel);
  }

  protected close(): void {
    this.panel.set(null);
  }

  async invite(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.showInvitation(await this.households.createInvite());
      this.inviteNotice.set(null);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancelInvite(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.households.cancelInvite();
      this.showInvitation(null);
      this.inviteNotice.set({ key: 'home.inviteCancelled' });
      this.close();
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

  async share(): Promise<void> {
    const text = this.i18n.t('home.inviteShareText', { household: this.household()?.name ?? '' });
    await this.document.defaultView?.navigator
      .share({ title: 'Squirl', text, url: this.link() })
      .catch(() => {});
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
