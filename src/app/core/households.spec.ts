import { TestBed } from '@angular/core/testing';
import { Households } from './households';
import { Supabase } from './supabase';

function setup() {
  const calls: unknown[][] = [];
  const query = {
    update: (values: unknown) => {
      calls.push(['update', values]);
      return query;
    },
    eq: (column: string, value: unknown) => {
      calls.push(['eq', column, value]);
      return Promise.resolve({ data: null, error: null });
    },
    select: () => query,
    limit: () => Promise.resolve({ data: [], error: null }),
  };
  const client = {
    from: (table: string) => {
      calls.push(['from', table]);
      return query;
    },
    rpc: vi.fn(async () => ({ data: null, error: null })),
  };
  TestBed.configureTestingModule({
    providers: [{ provide: Supabase, useValue: { configured: true, client } }],
  });
  return { households: TestBed.inject(Households), calls, client };
}

describe('Households', () => {
  it('renames the signed-in member, then reads the household again', async () => {
    const { households, calls } = setup();
    await households.rename('u1', 'Alexandre');
    expect(calls.slice(0, 3)).toEqual([
      ['from', 'household_members'],
      ['update', { display_name: 'Alexandre' }],
      ['eq', 'user_id', 'u1'],
    ]);
    expect(calls).toContainEqual(['from', 'households']);
  });

  it('leaves the household and forgets it', async () => {
    const { households, client } = setup();
    households.current.set({ id: 'h', name: 'Foyer', createdBy: 'u1', members: [] });
    await households.leave();
    expect(client.rpc).toHaveBeenCalledWith('leave_household');
    expect(households.current()).toBeNull();
  });
});
