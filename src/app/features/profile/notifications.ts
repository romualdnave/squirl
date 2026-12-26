import { Component, DOCUMENT, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { NotificationSettings, Topic, topics } from '../../core/notification-settings';
import { Push, PushUnavailable } from '../../core/push';
import { dayMonth } from '../../ui/dates';
import { LoadError } from '../../ui/load-error';
import { Skeleton } from '../../ui/skeleton';
import { Toggle } from '../../ui/toggle';

/** Profile › Notifications: this device, a test, and the kinds of notifications. */
@Component({
  selector: 'sq-notifications',
  imports: [RouterLink, TranslatePipe, Toggle, Skeleton, LoadError],
  template: `
    <nav class="topbar">
      <a routerLink="/profile" class="back">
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
        {{ 'profile.title' | t }}
      </a>
    </nav>
    <h1>{{ 'notif.title' | t }}</h1>

    <span class="eyebrow section-label">{{ 'notif.device' | t }}</span>
    @if (!push.known()) {
      <sq-skeleton>
        <div class="card rows">
          <sq-toggle [label]="'notif.switch' | t" [pending]="true" />
        </div>
      </sq-skeleton>
    } @else {
      @switch (push.state()) {
        @case ('install') {
          <section class="card box" data-testid="push-install">
            <h2>{{ 'notif.iosTitle' | t }}</h2>
            <p class="muted">{{ 'notif.iosBody' | t }}</p>
            <ol>
              <li>{{ 'notif.ios1' | t }}</li>
              <li>{{ 'notif.ios2' | t }}</li>
              <li>{{ 'notif.ios3' | t }}</li>
            </ol>
          </section>
        }
        @case ('denied') {
          <section class="card box" data-testid="push-denied">
            <h2>{{ 'notif.deniedTitle' | t }}</h2>
            <p class="muted">
              @if (push.appleDevice; as device) {
                {{ 'notif.deniedBodyApple' | t: { device: device } }}
              } @else {
                {{ 'notif.deniedBody' | t: { site: site } }}
              }
            </p>
            <button class="btn secondary" type="button" (click)="retry()" [disabled]="busy()">
              {{ 'notif.retry' | t }}
            </button>
          </section>
        }
        @case ('unsupported') {
          <section class="card box muted" data-testid="push-unsupported">
            <p>{{ 'notif.unsupported' | t }}</p>
            <p>{{ 'notif.unsupportedApp' | t }}</p>
            <p>{{ 'notif.unsupportedTry' | t }}</p>
          </section>
        }
        @default {
          <div class="card rows">
            <sq-toggle
              [label]="'notif.switch' | t"
              [hint]="since()"
              [on]="push.state() === 'on'"
              [disabled]="busy()"
              (changed)="setDevice($event)"
            />
            @if (push.state() === 'on') {
              <button class="row-button" type="button" (click)="test()" [disabled]="busy()">
                {{ 'notif.test' | t }}
              </button>
            }
          </div>
        }
      }
    }
    @if (done(); as done) {
      <p class="notice" role="status">{{ done | t }}</p>
    }
    @if (error(); as error) {
      <p class="form-error" role="alert">{{ error | t }}</p>
    }

    <span class="eyebrow section-label">{{ 'notif.when' | t }}</span>
    @if (settingsError(); as error) {
      <sq-load-error [error]="error" (retry)="loadSettings()" />
    } @else {
      <div class="card rows" data-testid="topics" [attr.aria-busy]="!settings.loaded()">
        @for (topic of topics; track topic) {
          <sq-toggle
            [label]="topicKey(topic) | t"
            [hint]="hintKey(topic) | t"
            [pending]="!settings.loaded()"
            [on]="!settings.muted().includes(topic)"
            [disabled]="saving()"
            (changed)="setTopic(topic, $event)"
          />
        }
      </div>
    }
    <p class="hint footnote">{{ 'notif.footnote' | t }}</p>
  `,
  styles: `
    .box {
      padding: 16px;
    }
    .box h2 {
      font-size: 18px;
      margin: 0 0 6px;
    }
    .box p {
      margin: 0;
    }
    .box p + p {
      margin-top: 8px;
    }
    ol {
      margin: 12px 0 0;
      padding-left: 20px;
    }
    .rows > * + * {
      border-top: 1px solid var(--line-soft);
    }
    .row-button {
      display: block;
      width: 100%;
      min-height: 52px;
      padding: 0 16px;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 16px var(--font-text);
      text-align: left;
      cursor: pointer;
    }
    .footnote {
      margin: 10px 4px 24px;
    }
  `,
})
export class Notifications implements OnInit {
  protected readonly push = inject(Push);
  protected readonly settings = inject(NotificationSettings);
  private readonly i18n = inject(I18n);

  protected readonly topics = topics;
  protected readonly topicKey = (topic: Topic) => `notif.${topic}` as MessageKey;
  protected readonly hintKey = (topic: Topic) => `notif.${topic}Hint` as MessageKey;
  protected readonly site = inject(DOCUMENT).defaultView?.location.host ?? '';

  protected readonly busy = signal(false);
  protected readonly saving = signal(false);
  protected readonly done = signal<MessageKey | null>(null);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly settingsError = signal<MessageKey | null>(null);

  /** "Android · Chrome · depuis le 4 déc." */
  protected readonly since = computed(() => {
    const device = this.push.device();
    if (!device) {
      return '';
    }
    const date = dayMonth(device.createdAt.slice(0, 10), this.i18n.locale());
    return device.device
      ? this.i18n.t('notif.since', { device: device.device, date })
      : this.i18n.t('notif.sinceOnly', { date });
  });

  ngOnInit(): void {
    void this.push.refresh();
    void this.loadSettings();
  }

  protected async loadSettings(): Promise<void> {
    this.settingsError.set(null);
    try {
      await this.settings.load();
    } catch (error) {
      // Those read earlier stay on screen.
      if (!this.settings.loaded()) {
        this.settingsError.set(errorMessage(error));
      }
    }
  }

  protected async setDevice(on: boolean): Promise<void> {
    await this.run(async () => {
      if (on) {
        const state = await this.push.enable();
        if (state === 'on') {
          this.done.set('notif.testSent');
        }
      } else {
        await this.push.disable();
      }
    });
  }

  protected async test(): Promise<void> {
    await this.run(async () => {
      await this.push.test();
      this.done.set('notif.testSent');
    });
  }

  /** After allowing notifications again in the browser's settings. */
  protected async retry(): Promise<void> {
    if ((await this.push.refresh()) === 'off') {
      await this.setDevice(true);
    }
  }

  protected async setTopic(topic: Topic, on: boolean): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.settings.set(topic, on);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.done.set(null);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(error instanceof PushUnavailable ? 'notif.unavailable' : errorMessage(error));
      await this.push.refresh();
    } finally {
      this.busy.set(false);
    }
  }
}
