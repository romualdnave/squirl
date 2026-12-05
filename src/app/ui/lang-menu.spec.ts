import { TestBed } from '@angular/core/testing';
import { I18n, langStorageKey } from '../core/i18n/i18n';
import { LangMenu } from './lang-menu';

function setup() {
  TestBed.configureTestingModule({ imports: [LangMenu] });
  const i18n = TestBed.inject(I18n);
  i18n.use('fr');
  const fixture = TestBed.createComponent(LangMenu);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const toggle = () => page.querySelector<HTMLButtonElement>('.toggle')!;
  const menu = () => page.querySelector('[role=group]');
  const option = (name: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('.menu button')].find(
      (b) => b.textContent?.trim() === name,
    )!;
  return { fixture, i18n, page, toggle, menu, option };
}

describe('LangMenu', () => {
  afterEach(() => {
    localStorage.removeItem(langStorageKey);
    document.body.innerHTML = '';
  });

  it('names the current language and keeps the list closed', () => {
    const { toggle, menu } = setup();
    expect(toggle().textContent?.trim()).toBe('Français');
    expect(toggle().getAttribute('aria-label')).toBe('Langue : Français');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(menu()).toBeNull();
  });

  it('opens the two languages, switches to English and remembers it', () => {
    const { fixture, i18n, toggle, menu, option } = setup();
    toggle().click();
    fixture.detectChanges();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(menu()?.getAttribute('aria-label')).toBe('Langue');
    expect(option('Français').getAttribute('aria-pressed')).toBe('true');
    expect(option('English').getAttribute('lang')).toBe('en');

    option('English').click();
    fixture.detectChanges();
    expect(i18n.lang()).toBe('en');
    expect(localStorage.getItem(langStorageKey)).toBe('en');
    expect(menu()).toBeNull();
    expect(toggle().textContent?.trim()).toBe('English');
    expect(toggle().getAttribute('aria-label')).toBe('Language: English');
    expect(document.activeElement).toBe(toggle());
  });

  it('closes on Escape and gives the focus back to the button', () => {
    const { fixture, page, toggle, menu } = setup();
    toggle().click();
    fixture.detectChanges();
    page
      .querySelector('.menu button')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(toggle());
  });

  it('closes on a click elsewhere, without changing the language', () => {
    const { fixture, i18n, toggle, menu } = setup();
    toggle().click();
    fixture.detectChanges();
    document.body.click();
    fixture.detectChanges();
    expect(menu()).toBeNull();
    expect(i18n.lang()).toBe('fr');
  });
});
