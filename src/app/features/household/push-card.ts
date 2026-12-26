import {
  Component,
  DOCUMENT,
  OnInit,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { Push, PushUnavailable } from '../../core/push';
import { ScreenShapes } from '../../core/screen-shapes';
import { PushCardSkeleton } from './push-card-skeleton';

/** Where the "Plus tard" choice is kept on the device. */
export const pushCardKey = 'squirl.pushCard';

/**
 * The home card offering notifications on this device, once the household
 * has its two members (spec §12.4). Never asked at first launch: the browser
 * is asked only when the button is touched.
 */
@Component({
  selector: 'sq-push-card',
  imports: [RouterLink, TranslatePipe, PushCardSkeleton],
  template: `
    @if (waiting()) {
      <sq-push-card-skeleton aria-hidden="true" />
    }
    @switch (step()) {
      @case ('ask') {
        <section class="card block" data-testid="push-card">
          <h2>{{ 'notif.cardTitle' | t }}</h2>
          <p class="muted">{{ 'notif.cardBody' | t: { name: other() } }}</p>
          <button class="btn primary" type="button" (click)="enable()" [disabled]="busy()">
            {{ 'notif.enable' | t }}
          </button>
          <button class="btn link" type="button" (click)="later()">{{ 'notif.later' | t }}</button>
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
        </section>
      }
      @case ('on') {
        <section class="card block" data-testid="push-card" role="status">
          <h2>{{ 'notif.onTitle' | t }}</h2>
          <p class="muted">{{ 'notif.onBody' | t }}</p>
          <a class="btn secondary" routerLink="/notifications">{{ 'notif.choose' | t }}</a>
          <button class="btn link" type="button" (click)="later()">{{ 'notif.ok' | t }}</button>
        </section>
      }
      @case ('denied') {
        <section class="card block" data-testid="push-card">
          <h2>{{ 'notif.deniedTitle' | t }}</h2>
          <p class="muted">{{ 'notif.blockedCard' | t }}</p>
          <a class="btn secondary" routerLink="/notifications">{{ 'notif.howTo' | t }}</a>
          <button class="btn link" type="button" (click)="later()">{{ 'notif.later' | t }}</button>
        </section>
      }
    }
  `,
  styles: `
    .block {
      padding: 16px;
      margin-top: 16px;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 6px;
    }
    p {
      margin: 0;
    }
  `,
})
export class PushCard implements OnInit {
  private readonly push = inject(Push);
  private readonly router = inject(Router);
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage;

  /** The other member's first name. */
  readonly other = input.required<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  /** Set once the browser answered, from this card. */
  private readonly answer = signal<'on' | 'denied' | null>(null);
  private readonly dismissed = signal(this.read() === 'later');

  protected readonly step = computed(() => {
    if (this.dismissed()) {
      return null;
    }
    if (this.answer()) {
      return this.answer();
    }
    const state = this.push.state();
    return state === 'off' || state === 'install' ? 'ask' : null;
  });

  /** The card was there last time, and the device has not told yet where it stands. */
  protected readonly waiting = computed(
    () => this.expected && !this.dismissed() && !this.push.known(),
  );
  private readonly shapes = inject(ScreenShapes);
  private readonly expected = this.shapes.get('home').push;

  constructor() {
    effect(() => {
      if (this.dismissed() || this.push.known()) {
        this.shapes.set('home', { ...this.shapes.get('home'), push: this.step() !== null });
      }
    });
  }

  ngOnInit(): void {
    void this.push.syncOnce();
  }

  protected async enable(): Promise<void> {
    if (this.push.state() === 'install') {
      // iPhone: the notifications screen explains how to install Squirl first.
      await this.router.navigateByUrl('/notifications');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const state = await this.push.enable();
      this.answer.set(state === 'on' ? 'on' : state === 'denied' ? 'denied' : null);
    } catch (error) {
      this.error.set(error instanceof PushUnavailable ? 'notif.unavailable' : errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected later(): void {
    this.dismissed.set(true);
    try {
      this.storage?.setItem(pushCardKey, 'later');
    } catch {
      // Private browsing may refuse storage: hidden until the next launch.
    }
  }

  private read(): string | null {
    try {
      return this.storage?.getItem(pushCardKey) ?? null;
    } catch {
      return null;
    }
  }
}
