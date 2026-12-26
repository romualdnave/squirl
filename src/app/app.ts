import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { Auth } from './core/auth';
import { errorMessage } from './core/errors';
import { TranslatePipe } from './core/i18n/i18n';
import { MessageKey } from './core/i18n/messages';
import { Supabase } from './core/supabase';
import { Opening } from './features/opening/opening';
import { MissingConfig } from './features/setup/missing-config';
import { LangMenu } from './ui/lang-menu';
import { Logo } from './ui/logo';
import { ProfileAvatar } from './ui/profile-avatar';
import { UpdateBanner } from './ui/update-banner';

/** The profile, and the screens opened from it, which lead back to it. */
const profilePages = ['/profile', '/notifications', '/whats-new'];

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    Logo,
    LangMenu,
    ProfileAvatar,
    MissingConfig,
    Opening,
    UpdateBanner,
    TranslatePipe,
  ],
  host: { '[class.signed-out]': 'signedOut()' },
  template: `
    <header class="brand">
      <div class="masthead">
        <span class="wordmark"><sq-logo [size]="22" /><span>Squirl</span></span>
        @if (showAvatar()) {
          <sq-profile-avatar />
        } @else if (avatarPending()) {
          <i class="sk avatar"></i>
        }
      </div>
      @if (signedOut()) {
        <p class="tagline">{{ 'app.tagline' | t }}</p>
      }
    </header>
    <main>
      @if (supabase.configured) {
        @if (opening(); as opening) {
          <sq-opening [url]="opening" [error]="openingError()" (retry)="reopen(opening)" />
        }
        <router-outlet />
      } @else {
        <sq-missing-config [missing]="supabase.missing" />
      }
    </main>
    @if (signedOut()) {
      <sq-lang-menu class="lang" />
    }
    <sq-update-banner />
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  private readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
    ),
    { initialValue: '' },
  );

  /** The address the app opens on, until a screen shows. */
  private readonly requested = signal<string | null>(null);
  protected readonly openingError = signal<MessageKey | null>(null);
  /** The same, on a device with a session: its placeholders show at once. */
  protected readonly opening = computed(() =>
    !this.path() && this.auth.returning ? this.requested() : null,
  );
  /** The screen shown, or being opened. */
  private readonly screen = computed(() => this.path() || (this.opening()?.split(/[?#]/)[0] ?? ''));

  constructor() {
    this.router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.requested.set(event.url);
        this.openingError.set(null);
      } else if (event instanceof NavigationError) {
        this.openingError.set(errorMessage(event.error));
      }
    });
  }

  /** Tries again to open the app, on the same screen. */
  protected reopen(url: string): void {
    void this.router.navigateByUrl(url, { onSameUrlNavigation: 'reload' });
  }

  /** Screens shown outside a session carry the tagline and the language menu. */
  protected readonly signedOut = computed(() => !this.auth.user() && !this.opening());
  /**
   * Every signed-in screen opens the profile from the header, except the
   * profile and the screens reached from it.
   */
  protected readonly showAvatar = computed(
    () => !!this.auth.user() && !profilePages.includes(this.screen()),
  );
  /** Its place in the header, while the session is read. */
  protected readonly avatarPending = computed(
    () =>
      !this.auth.user() &&
      !!this.opening() &&
      !this.openingError() &&
      !profilePages.includes(this.screen()),
  );
}
