import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { Auth } from './core/auth';
import { I18n } from './core/i18n/i18n';
import { Supabase } from './core/supabase';

function render(missing: string[], user: { id: string } | null = null) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: { user: () => user } },
      provideServiceWorker('ngsw-worker.js', { enabled: false }),
      { provide: Supabase, useValue: { missing, configured: missing.length === 0 } },
    ],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(App);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('App', () => {
  it('shows the brand, with the acorn as tall as the word', () => {
    const page = render([]);
    expect(page.querySelector('.wordmark')?.textContent).toContain('Squirl');
    const acorn = page.querySelector('.wordmark svg')!;
    expect(acorn.getAttribute('height')).toBe('22');
    expect(acorn.getAttribute('width')).toBe('17.81');
    expect(acorn.getAttribute('viewBox')).toBe('3.5 1.5 17 21');
  });

  it('shows the tagline and the language menu outside a session, and no footer', () => {
    const page = render([]);
    expect(page.querySelector('.tagline')?.textContent).toBe('Le budget mensuel du foyer, à deux.');
    expect(page.querySelector('sq-lang-menu')).not.toBeNull();
    expect(page.querySelector('footer')).toBeNull();
  });

  it('leaves out the tagline and the language menu once signed in', () => {
    const page = render([], { id: 'u' });
    expect(page.querySelector('.wordmark')?.textContent).toContain('Squirl');
    expect(page.querySelector('.tagline')).toBeNull();
    expect(page.querySelector('sq-lang-menu')).toBeNull();
    expect(page.querySelector('footer')).toBeNull();
  });

  it('shows the configuration screen when variables are missing', () => {
    const page = render(['SUPABASE_URL']);
    expect(page.querySelector('h1')?.textContent).toContain('Configuration manquante');
    expect(page.querySelector('code')?.textContent).toBe('SUPABASE_URL');
  });

  it('shows the router outlet when configured', () => {
    const page = render([]);
    expect(page.querySelector('sq-missing-config')).toBeNull();
    expect(page.querySelector('router-outlet')).not.toBeNull();
  });
});
