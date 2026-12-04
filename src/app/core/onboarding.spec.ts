import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Auth } from './auth';
import { Households } from './households';
import { pendingInvite } from './invite-code';
import { Onboarding } from './onboarding';
import { Push } from './push';

function setup(options: { household?: boolean; metadataInvite?: string; joinFails?: unknown }) {
  const current = signal<unknown>(undefined);
  const households = {
    current,
    load: vi.fn(async () => {
      const value = options.household ? { id: 'h' } : null;
      current.set(value);
      return value;
    }),
    join: vi.fn(async () => {
      if (options.joinFails) {
        throw options.joinFails;
      }
      current.set({ id: 'joined' });
    }),
    reset: vi.fn(),
  };
  const user = signal({
    id: 'u',
    email: 'sam@example.test',
    user_metadata: { name: 'Sam', invite: options.metadataInvite },
  });
  const auth = {
    user,
    name: () => 'Sam',
    updateMetadata: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
  };
  const router = { navigateByUrl: vi.fn(async () => true) };
  const push = { sync: vi.fn(async () => {}), forget: vi.fn(async () => {}) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Push, useValue: push },
      { provide: Auth, useValue: auth },
      { provide: Households, useValue: households },
      { provide: Router, useValue: router },
    ],
  });
  return { onboarding: TestBed.inject(Onboarding), households, auth, router, push };
}

describe('Onboarding', () => {
  afterEach(() => pendingInvite.clear());

  it('opens the start page without a household', async () => {
    const { onboarding, router } = setup({});
    await onboarding.afterSignIn();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/start');
  });

  it('opens the household home', async () => {
    const { onboarding, router } = setup({ household: true });
    await onboarding.afterSignIn();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/home');
  });

  it('joins the household of an invitation kept on the device', async () => {
    pendingInvite.set('oak-fern-123');
    const { onboarding, households, router } = setup({});
    await onboarding.afterSignIn();
    expect(households.join).toHaveBeenCalledWith('oak-fern-123', 'Sam');
    expect(pendingInvite.get()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/home');
  });

  it('joins with the invitation kept in the account, then forgets it', async () => {
    const { onboarding, households, auth } = setup({ metadataInvite: 'oak-fern-123' });
    await onboarding.afterSignIn();
    expect(households.join).toHaveBeenCalledWith('oak-fern-123', 'Sam');
    expect(auth.updateMetadata).toHaveBeenCalledWith({ invite: null });
  });

  it('explains an expired invitation and opens the start page', async () => {
    const { onboarding, router } = setup({
      metadataInvite: 'oak-fern-123',
      joinFails: { code: 'P0001', hint: 'invalid_invite' },
    });
    await onboarding.afterSignIn();
    expect(onboarding.notice()).toBe('error.invalidInvite');
    expect(router.navigateByUrl).toHaveBeenCalledWith('/start');
  });

  it('does not join when the account already has a household', async () => {
    pendingInvite.set('oak-fern-123');
    const { onboarding, households } = setup({ household: true });
    await onboarding.afterSignIn();
    expect(households.join).not.toHaveBeenCalled();
    expect(pendingInvite.get()).toBeNull();
  });

  it('keeps notifications of this device with the account signed in on it', async () => {
    const { onboarding, push } = setup({ household: true });
    await onboarding.afterSignIn();
    expect(push.sync).toHaveBeenCalled();
  });

  it('signs out and forgets the household', async () => {
    const { onboarding, households, auth, router, push } = setup({});
    await onboarding.signOut();
    expect(push.forget).toHaveBeenCalled();
    expect(auth.signOut).toHaveBeenCalled();
    expect(households.reset).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/signin');
  });
});
