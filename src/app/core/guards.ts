import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';
import { Households } from './households';

/** Pages for any signed-in account: its household, if any, is loaded first. */
export const signedIn: CanActivateFn = async () => {
  const auth = inject(Auth);
  const households = inject(Households);
  const router = inject(Router);
  await auth.whenReady();
  if (!auth.session()) {
    return router.createUrlTree(['/signin']);
  }
  await households.get();
  return true;
};

/** Sign-in and sign-up pages: a signed-in account goes home. */
export const signedOut: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.whenReady();
  return auth.session() ? router.createUrlTree(['/home']) : true;
};

/** Pages that need a household. */
export const withHousehold: CanActivateFn = async () => {
  const auth = inject(Auth);
  const households = inject(Households);
  const router = inject(Router);
  await auth.whenReady();
  if (!auth.session()) {
    return router.createUrlTree(['/signin']);
  }
  return (await households.get()) ? true : router.createUrlTree(['/start']);
};

/** Creating or joining a household: an account that has one goes home. */
export const withoutHousehold: CanActivateFn = async () => {
  const auth = inject(Auth);
  const households = inject(Households);
  const router = inject(Router);
  await auth.whenReady();
  if (!auth.session()) {
    return router.createUrlTree(['/signin']);
  }
  return (await households.get()) ? router.createUrlTree(['/home']) : true;
};
