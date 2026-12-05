import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Auth } from './auth';
import { signedIn, signedOut, withHousehold, withoutHousehold } from './guards';
import { Households } from './households';

function setup(session: boolean, household: boolean) {
  const get = vi.fn(async () => (household ? { id: 'h' } : null));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: Auth,
        useValue: { whenReady: async () => {}, session: signal(session ? {} : null) },
      },
      { provide: Households, useValue: { get } },
    ],
  });
  const router = TestBed.inject(Router);
  const run = async (guard: typeof signedIn) => {
    const result = await TestBed.runInInjectionContext(() =>
      guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
    return result instanceof UrlTree ? router.serializeUrl(result) : result;
  };
  return Object.assign(run, { get });
}

describe('guards', () => {
  it('send visitors to the sign-in page', async () => {
    const run = setup(false, false);
    expect(await run(signedIn)).toBe('/signin');
    expect(await run(withHousehold)).toBe('/signin');
    expect(await run(withoutHousehold)).toBe('/signin');
    expect(await run(signedOut)).toBe(true);
    expect(run.get).not.toHaveBeenCalled();
  });

  it('send an account without household to the start page', async () => {
    const run = setup(true, false);
    expect(await run(signedIn)).toBe(true);
    expect(await run(withHousehold)).toBe('/start');
    expect(await run(withoutHousehold)).toBe(true);
    expect(await run(signedOut)).toBe('/home');
  });

  it('let any account in its own pages, its household loaded first', async () => {
    const run = setup(true, true);
    expect(await run(signedIn)).toBe(true);
    expect(run.get).toHaveBeenCalledOnce();
  });

  it('send an account with a household home', async () => {
    const run = setup(true, true);
    expect(await run(withHousehold)).toBe(true);
    expect(await run(withoutHousehold)).toBe('/home');
  });
});
