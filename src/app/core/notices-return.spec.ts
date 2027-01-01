import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NoticesReturn, fromNotice } from './notices-return';

@Component({ template: '' })
class Blank {}

function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: '**', component: Blank }])],
  });
  const back = TestBed.inject(NoticesReturn);
  const router = TestBed.inject(Router);
  return {
    back,
    go: (url: string) => router.navigateByUrl(url),
    touch: (url: string) => router.navigateByUrl(url, { state: fromNotice }),
  };
}

describe('NoticesReturn', () => {
  it('leads the list back to the screen its bell was touched on, with its whole address', async () => {
    const { back, go } = setup();
    expect(back.url()).toBeNull();
    await go('/month/2026-12?line=l1');
    await go('/notices');
    expect(back.url()).toBe('/month/2026-12?line=l1');
    expect(back.returning()).toBe(false);
    // The way back is not an opening from the list.
    await go('/month/2026-12?line=l1');
    expect(back.leadsBack('/month/2026-12')).toBe(false);
    await go('/treasury');
    await go('/notices');
    expect(back.url()).toBe('/treasury');
  });

  it('leads what the list opened back to it, and the list still to where it was opened', async () => {
    const { back, go, touch } = setup();
    await go('/home');
    await go('/notices');
    await touch('/month/2026-12?line=l1');
    expect(back.leadsBack('/month/2026-12')).toBe(true);
    // The split leads back to the month, and the month still to the list.
    await go('/month/2026-12/split');
    expect(back.leadsBack('/month/2026-12/split')).toBe(false);
    await go('/profile');
    await go('/month/2026-12');
    expect(back.leadsBack('/month/2026-12')).toBe(true);
    await go('/notices');
    expect(back.returning()).toBe(true);
    expect(back.url()).toBe('/home');
  });

  it('never loops, even when the list opens the screen it was opened from', async () => {
    const { back, go, touch } = setup();
    await go('/month/2026-12');
    await go('/notices');
    await touch('/month/2026-12?line=l1');
    await go('/notices');
    expect(back.url()).toBe('/month/2026-12');
    await go('/month/2026-12');
    expect(back.leadsBack('/month/2026-12')).toBe(false);
  });

  it('forgets the list once the member goes elsewhere', async () => {
    const { back, go, touch } = setup();
    await go('/home');
    await go('/notices');
    await touch('/month/2026-12/split?member=me');
    expect(back.leadsBack('/month/2026-12/split')).toBe(true);
    await go('/treasury');
    await go('/month/2026-12/split');
    expect(back.leadsBack('/month/2026-12/split')).toBe(false);
    await go('/notices');
    expect(back.url()).toBe('/month/2026-12/split');
    // The home has no way back: its bell opens the list anew.
    await touch('/home');
    await go('/notices');
    expect(back.url()).toBe('/home');
    expect(back.returning()).toBe(false);
  });

  it('leads the settings and the patch notes back to where they were opened from', async () => {
    const { back, go, touch } = setup();
    await go('/home');
    await go('/notices');
    await go('/notifications');
    expect(back.leadsBack('/notifications')).toBe(true);
    await go('/notices');
    expect(back.url()).toBe('/home');
    expect(back.returning()).toBe(true);
    await touch('/whats-new');
    expect(back.leadsBack('/whats-new')).toBe(true);
    await go('/notices');
    await go('/profile');
    await go('/whats-new');
    expect(back.leadsBack('/whats-new')).toBe(false);
    await go('/profile');
    await go('/notices');
    expect(back.url()).toBe('/home');
    // From the home's card, the settings lead to the profile.
    await go('/home');
    await go('/notifications');
    expect(back.leadsBack('/notifications')).toBe(false);
  });
});
