import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Households } from './households';
import { I18n } from './i18n/i18n';
import { fromNotice } from './notices-return';
import { PageHead } from './page-head';

@Component({ template: '' })
class Blank {}

function setup(household: object | null = { id: 'h' }) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: Households, useValue: { current: signal(household) } },
    ],
  });
  TestBed.inject(I18n).use('fr');
  const heads = TestBed.inject(PageHead);
  /** The title of a screen, the address it leads back to, and that one's name. */
  const head = (path: string) => {
    const { title, back } = heads.of(path)!;
    return [title, back.link.toString(), back.label];
  };
  return { heads, head, router: TestBed.inject(Router) };
}

describe('PageHead', () => {
  it('leaves the brand on the home and on the screens before it', () => {
    const { heads } = setup();
    for (const path of ['', '/home', '/start', '/create', '/join/ABC', '/signin', '/nowhere']) {
      expect(heads.of(path)).toBeNull();
    }
  });

  it('titles each inner screen and leads back to the one above', () => {
    const { head } = setup();
    expect(head('/months')).toEqual(['Tous les mois', '/home', 'Foyer']);
    expect(head('/month/2026-12')).toEqual(['Décembre 2026', '/home', 'Foyer']);
    expect(head('/month/2026-12/split')).toEqual([
      'Répartition',
      '/month/2026-12',
      'Décembre 2026',
    ]);
    expect(head('/treasury')).toEqual(['Trésorerie', '/home', 'Foyer']);
    expect(head('/treasury/history')).toEqual(['Historique', '/treasury', 'Trésorerie']);
    expect(head('/household')).toEqual(['Réglages du foyer', '/home', 'Foyer']);
    expect(head('/categories')).toEqual(['Catégories', '/household', 'Réglages du foyer']);
    expect(head('/notifications')).toEqual(['Régler les notifications', '/profile', 'Profil']);
    expect(head('/whats-new')).toEqual(['Nouveautés', '/profile', 'Profil']);
  });

  it('leads a month opened from the list back to it', async () => {
    const { head, router } = setup();
    await router.navigateByUrl('/months');
    await router.navigateByUrl('/month/2026-12');
    expect(head('/month/2026-12')).toEqual(['Décembre 2026', '/months', 'Tous les mois']);
  });

  it('leads the profile back to the screen it was opened from, with its whole address', async () => {
    const { head, router } = setup();
    expect(head('/profile')).toEqual([null, '/home', 'Foyer']);
    await router.navigateByUrl('/month/2026-12?line=l1');
    await router.navigateByUrl('/profile');
    expect(head('/profile')).toEqual([null, '/month/2026-12?line=l1', 'Décembre 2026']);
    await router.navigateByUrl('/treasury/history');
    await router.navigateByUrl('/profile');
    expect(head('/profile')).toEqual([null, '/treasury/history', 'Historique']);
  });

  it('leads the notifications back to where their bell was, and what they open back to them', async () => {
    const { head, router } = setup();
    expect(head('/notices')).toEqual(['Notifications', '/home', 'Foyer']);
    await router.navigateByUrl('/treasury');
    await router.navigateByUrl('/notices');
    expect(head('/notices')).toEqual(['Notifications', '/treasury', 'Trésorerie']);
    await router.navigateByUrl('/month/2026-12?line=l1', { state: fromNotice });
    expect(head('/month/2026-12')).toEqual(['Décembre 2026', '/notices', 'Notifications']);
    expect(head('/month/2026-12/split')).toEqual([
      'Répartition',
      '/month/2026-12',
      'Décembre 2026',
    ]);
    await router.navigateByUrl('/notices');
    await router.navigateByUrl('/notifications');
    expect(head('/notifications')).toEqual([
      'Régler les notifications',
      '/notices',
      'Notifications',
    ]);
  });

  it('leads the profile back to the start without a household', () => {
    const { head } = setup(null);
    expect(head('/profile')).toEqual([null, '/start', 'Accueil']);
  });
});
