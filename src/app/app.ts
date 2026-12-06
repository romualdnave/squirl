import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { Auth } from './core/auth';
import { TranslatePipe } from './core/i18n/i18n';
import { Supabase } from './core/supabase';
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
        }
      </div>
      @if (signedOut()) {
        <p class="tagline">{{ 'app.tagline' | t }}</p>
      }
    </header>
    <main>
      @if (supabase.configured) {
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

  private readonly path = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects.split(/[?#]/)[0]),
    ),
    { initialValue: '' },
  );

  /** Screens shown outside a session carry the tagline and the language menu. */
  protected readonly signedOut = computed(() => !this.auth.user());
  /**
   * Every signed-in screen opens the profile from the header, except the
   * profile and the screens reached from it.
   */
  protected readonly showAvatar = computed(
    () => !this.signedOut() && !profilePages.includes(this.path()),
  );
}
