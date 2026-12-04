import { TestBed } from '@angular/core/testing';
import { Auth } from '../core/auth';
import { I18n, langStorageKey } from '../core/i18n/i18n';
import { LangSwitch } from './lang-switch';

function setup(signedIn: boolean) {
  const updateMetadata = vi.fn(async () => {});
  TestBed.configureTestingModule({
    imports: [LangSwitch],
    providers: [
      { provide: Auth, useValue: { user: () => (signedIn ? { id: 'u' } : null), updateMetadata } },
    ],
  });
  const i18n = TestBed.inject(I18n);
  i18n.use('fr');
  const fixture = TestBed.createComponent(LangSwitch);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const button = (name: string) =>
    [...page.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!;
  return { fixture, i18n, updateMetadata, page, button };
}

describe('LangSwitch', () => {
  afterEach(() => localStorage.removeItem(langStorageKey));

  it('switches to English and remembers it, in the account too', () => {
    const { fixture, i18n, updateMetadata, page, button } = setup(true);
    expect(page.querySelector('[role=group]')?.getAttribute('aria-label')).toBe('Langue');
    expect(button('Français').getAttribute('aria-pressed')).toBe('true');
    expect(button('English').getAttribute('lang')).toBe('en');

    button('English').click();
    fixture.detectChanges();
    expect(i18n.lang()).toBe('en');
    expect(localStorage.getItem(langStorageKey)).toBe('en');
    expect(updateMetadata).toHaveBeenCalledWith({ locale: 'en' });
    expect(button('English').getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('[role=group]')?.getAttribute('aria-label')).toBe('Language');

    // The current language again: nothing to do.
    button('English').click();
    expect(updateMetadata).toHaveBeenCalledTimes(1);
  });

  it('keeps the choice on the device only when signed out', () => {
    const { i18n, updateMetadata, button } = setup(false);
    button('English').click();
    expect(i18n.lang()).toBe('en');
    expect(updateMetadata).not.toHaveBeenCalled();
  });
});
