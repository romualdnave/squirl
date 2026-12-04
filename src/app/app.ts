import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from './core/i18n/i18n';
import { Supabase } from './core/supabase';
import { MissingConfig } from './features/setup/missing-config';
import { LangSwitch } from './ui/lang-switch';
import { Logo } from './ui/logo';
import { UpdateBanner } from './ui/update-banner';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Logo, LangSwitch, MissingConfig, UpdateBanner, TranslatePipe],
  template: `
    <header class="brand">
      <span class="wordmark"><sq-logo [size]="23" />Squirl</span>
    </header>
    <main>
      @if (supabase.configured) {
        <router-outlet />
      } @else {
        <sq-missing-config [missing]="supabase.missing" />
      }
    </main>
    <footer class="muted">
      <span>{{ 'app.tagline' | t }}</span>
      <sq-lang-switch />
    </footer>
    <sq-update-banner />
  `,
  styleUrl: './app.css',
})
export class App {
  protected readonly supabase = inject(Supabase);
}
