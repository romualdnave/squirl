import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  NavigationEnd,
  NavigationError,
  NavigationStart,
  Router,
  RouterLink,
  RouterOutlet,
} from '@angular/router';
import { filter, map } from 'rxjs';
import { Auth } from './core/auth';
import { errorMessage } from './core/errors';
import { TranslatePipe } from './core/i18n/i18n';
import { MessageKey } from './core/i18n/messages';
import { PageHead } from './core/page-head';
import { Supabase } from './core/supabase';
import { Opening } from './features/opening/opening';
import { MissingConfig } from './features/setup/missing-config';
import { Bell } from './ui/bell';
import { LangMenu } from './ui/lang-menu';
import { Logo } from './ui/logo';
import { ProfileAvatar } from './ui/profile-avatar';
import { TopBar } from './ui/top-bar';
import { UpdateBanner } from './ui/update-banner';

/** The profile, and the screens opened from it, which lead back to it. */
const profilePages = ['/profile', '/notifications', '/whats-new'];

@Component({
  selector: 'app-root',
  imports: [
    RouterLink,
    RouterOutlet,
    Logo,
    LangMenu,
    Bell,
    ProfileAvatar,
    TopBar,
    MissingConfig,
    Opening,
    UpdateBanner,
    TranslatePipe,
  ],
  host: { '[class.signed-out]': 'signedOut()' },
  template: `
    <header
      class="brand"
      [class.topbar]="head()"
      [class.titled]="head()?.title"
      [sqTopBar]="!!head()"
    >
      <div class="masthead">
        @if (head(); as head) {
          <div class="head">
            <a
              class="back"
              [routerLink]="head.back.link"
              [attr.aria-label]="'nav.back' | t: { screen: head.back.label }"
              data-testid="back"
            >
              <svg
                width="28"
                height="28"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M15 6l-6 6 6 6" />
              </svg>
            </a>
            @if (head.title) {
              <h1>{{ head.title }}</h1>
            }
          </div>
        } @else {
          <span class="wordmark"><sq-logo [size]="22" /><span>Squirl</span></span>
        }
        @if (showAvatar()) {
          <div class="tools">
            <sq-bell [list]="screen() === '/notices'" />
            <sq-profile-avatar />
          </div>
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
  private readonly pageHead = inject(PageHead);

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
  protected readonly screen = computed(
    () => this.path() || (this.opening()?.split(/[?#]/)[0] ?? ''),
  );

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
  /** On the inner screens, the way back and the title take the brand's place. */
  protected readonly head = computed(() =>
    this.signedOut() || this.openingError() ? null : this.pageHead.of(this.screen()),
  );
  /**
   * Every signed-in screen opens the notifications and the profile from the
   * header, except the profile and the screens reached from it.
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
