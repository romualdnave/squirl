import { TestBed } from '@angular/core/testing';
import { Household, Households, splitMembers } from './households';
import { Supabase } from './supabase';

function setup(rows: unknown[] = [], rpcData: unknown = null) {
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
    delete: () => {
      calls.push(['delete']);
      return query;
    },
    is: (column: string, value: unknown) => {
      calls.push(['is', column, value]);
      return Promise.resolve({ data: null, error: null });
    },
    not: (column: string, operator: string, value: unknown) => {
      calls.push(['not', column, operator, value]);
      return query;
    },
    order: () => query,
    limit: () => Promise.resolve({ data: rows, error: null }),
  };
  const client = {
    from: (table: string) => {
      calls.push(['from', table]);
      return query;
    },
    rpc: vi.fn(async () => ({ data: rpcData, error: null })),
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

  it('renames the household, then reads it again', async () => {
    const { households, calls } = setup();
    households.current.set({ id: 'h', name: 'Foyer', createdBy: 'u1', members: [], planned: null });
    await households.renameHousehold('Alex & Sam');
    expect(calls.slice(0, 3)).toEqual([
      ['from', 'households'],
      ['update', { name: 'Alex & Sam' }],
      ['eq', 'id', 'h'],
    ]);
    expect(calls.filter((call) => call[0] === 'from')).toHaveLength(2);
  });

  it('leaves the household and forgets it', async () => {
    const { households, client } = setup();
    households.current.set({ id: 'h', name: 'Foyer', createdBy: 'u1', members: [], planned: null });
    await households.leave();
    expect(client.rpc).toHaveBeenCalledWith('leave_household');
    expect(households.current()).toBeNull();
  });
});

describe('the planned member', () => {
  const row = {
    id: 'h',
    name: 'Foyer',
    created_by: 'u1',
    household_members: [{ user_id: 'u1', display_name: 'Alex', joined_at: '2026-12-01T10:00:00Z' }],
  };

  it.each([[{ id: 'p1', display_name: 'Sam' }], [[{ id: 'p1', display_name: 'Sam' }]]])(
    'is read with the household (%j)',
    async (planned) => {
      const { households } = setup([{ ...row, planned_members: planned }]);
      expect((await households.load())?.planned).toEqual({ id: 'p1', displayName: 'Sam' });
    },
  );

  it.each([[null], [[]]])('is null when there is none (%j)', async (planned) => {
    const { households } = setup([{ ...row, planned_members: planned }]);
    expect((await households.load())?.planned).toBeNull();
  });

  it('is declared and removed through the functions', async () => {
    const { households, client } = setup();
    await households.plan('  Sam ');
    expect(client.rpc).toHaveBeenCalledWith('plan_member', { p_display_name: 'Sam' });
    await households.unplan();
    expect(client.rpc).toHaveBeenCalledWith('unplan_member');
  });

  it('is optional at creation', async () => {
    const { households, client } = setup();
    await households.create('Foyer', 'Alex', ['Logement'], '  ');
    expect(client.rpc).toHaveBeenCalledWith('create_household', {
      p_name: 'Foyer',
      p_display_name: 'Alex',
      p_categories: ['Logement'],
      p_planned_name: null,
    });
    await households.create('Foyer', 'Alex', [], ' Sam ');
    expect(client.rpc).toHaveBeenLastCalledWith(
      'create_household',
      expect.objectContaining({ p_planned_name: 'Sam' }),
    );
  });
});

describe('splitMembers', () => {
  const alex = { userId: 'u1', displayName: 'Alex', joinedAt: '2026-12-01' };
  const sam = { userId: 'u2', displayName: 'Sam', joinedAt: '2026-12-02' };
  const household = (members: Household['members'], planned: Household['planned']): Household => ({
    id: 'h',
    name: 'Foyer',
    createdBy: 'u1',
    members,
    planned,
  });

  it('counts the planned member after the member', () => {
    expect(splitMembers(household([alex], { id: 'p1', displayName: 'Sam' }))).toEqual([
      alex,
      { userId: 'p1', displayName: 'Sam', joinedAt: '', planned: true },
    ]);
  });

  it('keeps the members in the order they joined', () => {
    expect(splitMembers(household([sam, alex], null))).toEqual([alex, sam]);
  });

  it('ignores a planned member once the household has two members', () => {
    expect(splitMembers(household([alex, sam], { id: 'p1', displayName: 'Kim' }))).toEqual([
      alex,
      sam,
    ]);
  });

  it('is empty without a household', () => {
    expect(splitMembers(null)).toEqual([]);
  });
});

describe('declining and cancelling an invitation', () => {
  it('declines a code through the database', async () => {
    const { households, client } = setup();
    await households.decline('oak-fern-elm-1234');
    expect(client.rpc).toHaveBeenCalledWith('decline_invite', { p_code: 'oak-fern-elm-1234' });
  });

  it('cancels by deleting the unused codes', async () => {
    const { households, calls } = setup();
    await households.cancelInvite();
    expect(calls).toEqual([['from', 'invites'], ['delete'], ['is', 'used_at', null]]);
  });

  it('reads when the invitation was declined', async () => {
    const { households, calls } = setup([{ declined_at: '2026-12-06T13:02:00Z' }]);
    expect(await households.declinedAt()).toBe('2026-12-06T13:02:00Z');
    expect(calls).toContainEqual(['not', 'declined_at', 'is', null]);
  });

  it('is null when no invitation was declined', async () => {
    const { households } = setup([]);
    expect(await households.declinedAt()).toBeNull();
  });
});

describe('the invitation preview', () => {
  it('reads the place that is ready, months as keys', async () => {
    const { households } = setup(
      [],
      [
        {
          household_name: 'Foyer',
          inviter_name: 'Alex',
          planned_name: 'Sam',
          months: 18,
          first_month: '2025-07-01',
          last_month: '2026-12-01',
          income_first: '2026-09-01',
          income_last: '2026-12-01',
        },
      ],
    );
    expect(await households.preview('acorn-oak-123')).toEqual({
      householdName: 'Foyer',
      inviterName: 'Alex',
      plannedName: 'Sam',
      months: 18,
      firstMonth: '2025-07',
      lastMonth: '2026-12',
      incomeFirst: '2026-09',
      incomeLast: '2026-12',
    });
  });

  it('is null for a code that is no good', async () => {
    const { households } = setup([], []);
    expect(await households.preview('nope')).toBeNull();
  });
});
