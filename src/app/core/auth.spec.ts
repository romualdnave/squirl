import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { latestRelease } from './changelog';
import { Supabase } from './supabase';

function setup(auth: Record<string, unknown>) {
  const client = {
    auth: {
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      getSession: async () => ({ data: { session: null }, error: null }),
      ...auth,
    },
  };
  TestBed.configureTestingModule({
    providers: [{ provide: Supabase, useValue: { configured: true, client } }],
  });
  return TestBed.inject(Auth);
}

describe('Auth', () => {
  it('stores the first name, the language and the invitation at sign-up', async () => {
    const signUp = vi.fn(async () => ({
      data: { user: { identities: [{}] }, session: null },
      error: null,
    }));
    const auth = setup({ signUp });
    await auth.signUp('sam@example.test', 'password', 'Sam', 'oak-fern-123');
    expect(signUp).toHaveBeenCalledWith({
      email: 'sam@example.test',
      password: 'password',
      options: {
        data: {
          name: 'Sam',
          locale: expect.any(String),
          invite: 'oak-fern-123',
          lastSeenRelease: latestRelease,
          joinedRelease: latestRelease,
        },
      },
    });
  });

  it('reports an address that already has an account', async () => {
    const auth = setup({
      signUp: async () => ({ data: { user: { identities: [] }, session: null }, error: null }),
    });
    await expect(auth.signUp('a@example.test', 'password', 'A', null)).rejects.toEqual({
      code: 'user_already_exists',
    });
  });

  it('throws Supabase errors', async () => {
    const auth = setup({
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: { code: 'invalid_credentials' },
      }),
    });
    await expect(auth.signIn('a@example.test', 'nope')).rejects.toEqual({
      code: 'invalid_credentials',
    });
    expect(auth.session()).toBeNull();
  });

  it('keeps the session after a confirmed code', async () => {
    const session = { user: { id: 'u', user_metadata: { name: 'Sam' } } };
    const auth = setup({ verifyOtp: async () => ({ data: { session }, error: null }) });
    await auth.verifySignUp('sam@example.test', '123456');
    expect(auth.name()).toBe('Sam');
  });

  it('signs out of this device when signing out everywhere fails', async () => {
    const signOut = vi.fn(async (options?: { scope: string }) => ({
      error: options?.scope === 'local' ? null : { name: 'AuthRetryableFetchError' },
    }));
    const auth = setup({ signOut });
    await auth.whenReady();
    auth.session.set({ user: { id: 'u', user_metadata: {} } } as never);

    await auth.signOut();
    expect(signOut).toHaveBeenLastCalledWith({ scope: 'local' });
    expect(auth.session()).toBeNull();
  });

  it('checks the current password and tells a wrong one apart', async () => {
    const session = { user: { id: 'u', email: 'sam@example.test', user_metadata: {} } };
    const signInWithPassword = vi.fn(async ({ password }: { password: string }) =>
      password === 'right'
        ? { data: { session, user: session.user }, error: null }
        : { data: { session: null, user: null }, error: { code: 'invalid_credentials' } },
    );
    const auth = setup({ signInWithPassword });
    await auth.whenReady();
    auth.session.set(session as never);

    await auth.checkPassword('right');
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: 'sam@example.test',
      password: 'right',
    });
    await expect(auth.checkPassword('wrong')).rejects.toEqual({ code: 'wrong_current' });
  });

  it('changes the address with a code from each address', async () => {
    const before = { user: { id: 'u', email: 'old@example.test', user_metadata: {} } };
    const pending = { ...before.user, new_email: 'new@example.test' };
    const after = { user: { id: 'u', email: 'new@example.test', user_metadata: {} } };
    const updateUser = vi.fn(async () => ({ data: { user: pending }, error: null }));
    const verifyOtp = vi
      .fn()
      .mockResolvedValueOnce({ data: { user: null, session: null }, error: null })
      .mockResolvedValueOnce({ data: { user: after.user, session: after }, error: null });
    const auth = setup({ updateUser, verifyOtp });
    await auth.whenReady();
    auth.session.set(before as never);

    await auth.changeEmail('new@example.test');
    expect(updateUser).toHaveBeenCalledWith({ email: 'new@example.test' });
    expect(auth.user()?.new_email).toBe('new@example.test');

    await auth.confirmEmailChange('old@example.test', '111111');
    expect(auth.user()?.email).toBe('old@example.test');
    await auth.confirmEmailChange('new@example.test', '222222');
    expect(verifyOtp).toHaveBeenLastCalledWith({
      email: 'new@example.test',
      token: '222222',
      type: 'email_change',
    });
    expect(auth.user()?.email).toBe('new@example.test');
  });
});
