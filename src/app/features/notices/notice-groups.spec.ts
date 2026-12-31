import { TestBed } from '@angular/core/testing';
import { I18n, Lang } from '../../core/i18n/i18n';
import { groupName, unbroken, when } from './notice-groups';

const now = new Date(2026, 11, 20, 9, 0);

function say(lang: Lang, ...date: [number, number, number, number, number]) {
  const i18n = TestBed.inject(I18n);
  i18n.use(lang);
  const t: Parameters<typeof when>[3] = (key, params) => i18n.t(key, params);
  const at = new Date(...date);
  return [groupName(at, now, i18n.locale(), t), when(at, now, i18n.locale(), t)];
}

describe('notice groups', () => {
  it('goes from the time of the day to the month', () => {
    expect(say('fr', 2026, 11, 20, 8, 5)).toEqual(['Aujourd’hui', '08:05']);
    expect(say('fr', 2026, 11, 19, 23, 59)).toEqual(['Hier', '23:59']);
    expect(say('fr', 2026, 11, 1, 19, 31)).toEqual(['Plus tôt en décembre', '1er déc. à 19:31']);
    expect(say('fr', 2026, 10, 24, 20, 15)).toEqual(['Novembre', '24 nov. à 20:15']);
    expect(say('en', 2026, 11, 5, 18, 20)).toEqual(['Earlier in December', '5 Dec at 18:20']);
    expect(say('en', 2026, 9, 3, 7, 0)).toEqual(['October', '3 Oct at 07:00']);
  });

  it('keeps amounts on one line', () => {
    expect(unbroken('le 2 déc. : 1 408,03 €, 54,21 %')).toBe(
      'le 2 déc. : 1\u00a0408,03\u00a0€, 54,21\u00a0%',
    );
  });
});
