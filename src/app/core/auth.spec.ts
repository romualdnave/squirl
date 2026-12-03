import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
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
      options: { data: { name: 'Sam', locale: expect.any(String), invite: 'oak-fern-123' } },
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
});
