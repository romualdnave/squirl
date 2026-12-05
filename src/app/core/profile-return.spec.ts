import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ProfileReturn } from './profile-return';

@Component({ template: '' })
class Blank {}

describe('ProfileReturn', () => {
  it('remembers the last screen opened before the profile and the screens it opens', async () => {
    const paths = [
      'start',
      'create',
      'month/:key',
      'profile',
      'notifications',
      'whats-new',
      'categories',
    ];
    TestBed.configureTestingModule({
      providers: [provideRouter(paths.map((path) => ({ path, component: Blank })))],
    });
    const back = TestBed.inject(ProfileReturn);
    const router = TestBed.inject(Router);
    expect(back.url()).toBeNull();

    await router.navigateByUrl('/start');
    await router.navigateByUrl('/create');
    await router.navigateByUrl('/profile');
    expect(back.url()).toBe('/create');

    for (const url of ['/notifications', '/profile', '/whats-new', '/categories', '/profile']) {
      await router.navigateByUrl(url);
    }
    expect(back.url()).toBe('/create');

    await router.navigateByUrl('/month/2026-12');
    expect(back.url()).toBe('/month/2026-12');
  });
});
