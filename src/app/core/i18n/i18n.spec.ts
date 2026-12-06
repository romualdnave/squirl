import { TestBed } from '@angular/core/testing';
import { I18n, elide, elidesBefore, interpolate, langFor, langStorageKey } from './i18n';
import { en, fr } from './messages';

describe('langFor', () => {
  it('picks the first supported language', () => {
    expect(langFor(['de-DE', 'en-US', 'fr-FR'])).toBe('en');
    expect(langFor(['fr-CA'])).toBe('fr');
  });

  it('falls back to French', () => {
    expect(langFor(['de-DE'])).toBe('fr');
    expect(langFor([])).toBe('fr');
  });
});

describe('interpolate', () => {
  it('replaces known placeholders only', () => {
    expect(interpolate('Bonjour {name}, {missing}', { name: 'Alex' })).toBe(
      'Bonjour Alex, {missing}',
    );
  });
});

describe('dictionaries', () => {
  it('have the same keys and no empty string', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort());
    for (const text of [...Object.values(fr), ...Object.values(en)]) {
      expect(text.trim()).not.toBe('');
    }
  });
});

describe('I18n', () => {
  it('switches language and updates the document', () => {
    const i18n = TestBed.inject(I18n);
    i18n.use('en');
    expect(i18n.t('home.inviteNamed', { name: 'Sam' })).toBe('Invite Sam');
    expect(i18n.locale()).toBe('en-GB');
    expect(document.documentElement.lang).toBe('en');
    i18n.use('fr');
    expect(i18n.t('home.inviteNamed', { name: 'Sam' })).toBe('Inviter Sam');
  });

  it('remembers a language chosen by hand, over the browser one', () => {
    localStorage.removeItem(langStorageKey);
    const browser = TestBed.inject(I18n).lang();
    const other = browser === 'fr' ? 'en' : 'fr';

    TestBed.inject(I18n).use(other);
    TestBed.resetTestingModule();
    expect(TestBed.inject(I18n).lang()).toBe(browser);

    TestBed.inject(I18n).choose(other);
    expect(localStorage.getItem(langStorageKey)).toBe(other);
    TestBed.resetTestingModule();
    expect(TestBed.inject(I18n).lang()).toBe(other);
    localStorage.removeItem(langStorageKey);
  });
});

describe('elide', () => {
  it('elides "de" before a month that starts with a vowel', () => {
    expect(elide('Rattrapage de octobre')).toBe('Rattrapage d’octobre');
    expect(elide('Excédent de août, de avril et de mai')).toBe(
      'Excédent d’août, d’avril et de mai',
    );
    expect(elide('De octobre')).toBe('D’octobre');
    expect(elide('Budget de novembre')).toBe('Budget de novembre');
  });
});

describe('elidesBefore', () => {
  it('elides before a vowel, not before a consonant or an h', () => {
    expect(elidesBefore('Alex')).toBe(true);
    expect(elidesBefore('Émile')).toBe(true);
    expect(elidesBefore(' yann')).toBe(true);
    expect(elidesBefore('Romuald')).toBe(false);
    expect(elidesBefore('Hugo')).toBe(false);
  });
});
