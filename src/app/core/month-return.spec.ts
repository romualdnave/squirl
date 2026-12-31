import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MonthReturn } from './month-return';

@Component({ template: '' })
class Blank {}

describe('MonthReturn', () => {
  it('leads a month back to the list only when it was opened from there', async () => {
    const paths = [
      'home',
      'months',
      'treasury',
      'month/:key',
      'month/:key/split',
      'categories',
      'profile',
      'notices',
      'notifications',
      'whats-new',
    ];
    TestBed.configureTestingModule({
      providers: [provideRouter(paths.map((path) => ({ path, component: Blank })))],
    });
    const back = TestBed.inject(MonthReturn);
    const router = TestBed.inject(Router);
    expect(back.fromList()).toBe(false);

    await router.navigateByUrl('/months');
    await router.navigateByUrl('/month/2026-09');
    expect(back.fromList()).toBe(true);

    // Screens opened from the month keep it.
    for (const url of [
      '/month/2026-09/split',
      '/month/2026-09',
      '/categories?from=2026-09',
      '/profile',
      '/notices',
      '/notifications',
      '/month/2026-09',
    ]) {
      await router.navigateByUrl(url);
    }
    expect(back.fromList()).toBe(true);

    // Opened from the home or the treasury, it leads back home.
    await router.navigateByUrl('/home');
    await router.navigateByUrl('/month/2026-12');
    expect(back.fromList()).toBe(false);
    await router.navigateByUrl('/treasury');
    await router.navigateByUrl('/month/2026-11');
    expect(back.fromList()).toBe(false);
  });
});
