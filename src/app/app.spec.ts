import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { Auth } from './core/auth';
import { Households } from './core/households';
import { I18n } from './core/i18n/i18n';
import { Live } from './core/live';
import { Supabase } from './core/supabase';

@Component({ template: '' })
class Blank {}

function render(missing: string[], user: { id: string } | null = null) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter(
        ['start', 'home', 'month', 'profile', 'notices', 'notifications', 'whats-new'].map(
          (path) => ({
            path,
            component: Blank,
          }),
        ),
      ),
      { provide: Auth, useValue: { user: () => user, name: () => 'alex' } },
      { provide: Households, useValue: { current: signal(null) } },
      { provide: Live, useValue: { version: signal(0), notices: signal(0) } },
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
  // jsdom has no scrolling (see ui/top-bar.ts).
  beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
  afterEach(() => vi.unstubAllGlobals());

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

  it('shows the profile avatar once signed in, except on the profile and the screens it opens', async () => {
    render([], { id: 'u' });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);
    for (const url of ['/start', '/home', '/month', '/profile', '/notifications', '/whats-new']) {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
      const avatar = (fixture.nativeElement as HTMLElement).querySelector(
        '.masthead [data-testid=profile-link]',
      );
      if (['/profile', '/notifications', '/whats-new'].includes(url)) {
        expect(avatar).toBeNull();
        continue;
      }
      expect(avatar!.getAttribute('href')).toBe('/profile');
      expect(avatar!.getAttribute('aria-label')).toBe('Profil');
      expect(avatar!.textContent?.trim()).toBe('A');
    }
  });

  it('shows the bell beside the avatar, and the settings in its place on the list', async () => {
    render([], { id: 'u' });
    const router = TestBed.inject(Router);
    TestBed.inject(Households).current.set({ id: 'h', members: [] } as never);
    const fixture = TestBed.createComponent(App);
    const page = fixture.nativeElement as HTMLElement;
    const open = async (url: string) => {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await open('/home');
    expect(page.querySelector('[data-testid=bell]')?.getAttribute('href')).toBe('/notices');
    await open('/notices');
    expect(page.querySelector('[data-testid=bell]')).toBeNull();
    const cog = page.querySelector('[data-testid=notices-settings]')!;
    expect(cog.getAttribute('href')).toBe('/notifications');
    expect(cog.getAttribute('aria-label')).toBe('Régler les notifications');
    expect(page.querySelector('[data-testid=profile-link]')).not.toBeNull();
    await open('/profile');
    expect(page.querySelector('sq-bell')).toBeNull();
  });

  it('gives the way back and the title in place of the brand on the inner screens', async () => {
    render([], { id: 'u' });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);
    const page = fixture.nativeElement as HTMLElement;
    const open = async (url: string) => {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await open('/whats-new');
    expect(page.querySelector('.wordmark')).toBeNull();
    expect(page.querySelector('.masthead h1')?.textContent).toBe('Nouveautés');
    const back = page.querySelector('.masthead [data-testid=back]')!;
    expect(back.getAttribute('href')).toBe('/profile');
    expect(back.getAttribute('aria-label')).toBe('Retour : Profil');

    // The profile shows its own title, the account's name.
    await open('/profile');
    expect(page.querySelector('.masthead [data-testid=back]')).not.toBeNull();
    expect(page.querySelector('.masthead h1')).toBeNull();

    await open('/home');
    expect(page.querySelector('.masthead [data-testid=back]')).toBeNull();
    expect(page.querySelector('.wordmark')?.textContent).toContain('Squirl');
  });

  it('leaves the profile avatar out of the screens outside a session', async () => {
    render([]);
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/start');
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('sq-profile-avatar')).toBeNull();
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
