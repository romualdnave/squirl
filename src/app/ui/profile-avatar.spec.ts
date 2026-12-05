import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth } from '../core/auth';
import { Households } from '../core/households';
import { I18n } from '../core/i18n/i18n';
import { WhatsNew } from '../core/whats-new';
import { ProfileAvatar } from './profile-avatar';

function render(household: unknown, unread = false) {
  TestBed.configureTestingModule({
    imports: [ProfileAvatar],
    providers: [
      provideRouter([]),
      {
        provide: Auth,
        useValue: { user: () => ({ id: 'u', email: 'sam@example.org' }), name: () => 'alex' },
      },
      { provide: Households, useValue: { current: signal(household) } },
      { provide: WhatsNew, useValue: { unread: () => unread } },
    ],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(ProfileAvatar);
  fixture.detectChanges();
  return fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
}

describe('ProfileAvatar', () => {
  it('opens the profile with the account first name initial, without a household', () => {
    const link = render(null);
    expect(link.getAttribute('href')).toBe('/profile');
    expect(link.getAttribute('aria-label')).toBe('Profil');
    expect(link.textContent?.trim()).toBe('A');
    expect(link.querySelector('.dot')).toBeNull();
  });

  it('prefers the first name given in the household', () => {
    const link = render({ members: [{ userId: 'u', displayName: 'Robin' }] });
    expect(link.textContent?.trim()).toBe('R');
  });

  it('marks unread patch notes with a dot', () => {
    const link = render(null, true);
    expect(link.querySelector('.dot')?.getAttribute('aria-label')).toBe('non lu');
  });
});
