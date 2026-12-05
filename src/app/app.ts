import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Auth } from './core/auth';
import { TranslatePipe } from './core/i18n/i18n';
import { Supabase } from './core/supabase';
import { MissingConfig } from './features/setup/missing-config';
import { LangMenu } from './ui/lang-menu';
import { Logo } from './ui/logo';
import { UpdateBanner } from './ui/update-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Logo, LangMenu, MissingConfig, UpdateBanner, TranslatePipe],
  host: { '[class.signed-out]': 'signedOut()' },
  template: `
    <header class="brand">
      <span class="wordmark"><sq-logo [size]="22" /><span>Squirl</span></span>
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

  /** Screens shown outside a session carry the tagline and the language menu. */
  protected readonly signedOut = computed(() => !this.auth.user());
}
