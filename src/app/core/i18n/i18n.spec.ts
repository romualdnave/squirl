import { TestBed } from '@angular/core/testing';
import { I18n, interpolate, langFor } from './i18n';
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
    expect(i18n.t('home.hello', { name: 'Sam' })).toBe('Hello Sam');
    expect(i18n.locale()).toBe('en-GB');
    expect(document.documentElement.lang).toBe('en');
    i18n.use('fr');
    expect(i18n.t('home.hello', { name: 'Sam' })).toBe('Bonjour Sam');
  });
});
