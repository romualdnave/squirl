import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app';
import { Auth } from './core/auth';
import { I18n } from './core/i18n/i18n';
import { Supabase } from './core/supabase';

function render(missing: string[]) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: { user: () => null } },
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
  it('shows the brand', () => {
    expect(render([]).querySelector('.wordmark')?.textContent).toContain('Squirl');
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
