import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Auth } from './auth';
import { Live } from './live';
import { Notices } from './notices';
import { Supabase } from './supabase';
import { WhatsNew } from './whats-new';

interface Stored {
  id: string;
  type: string;
  month: string | null;
  entries: object[];
  created_at: string;
  read_at: string | null;
}

const row = (id: string, day: string, read = false): Stored => ({
  id,
  type: 'N3',
  month: '2026-12-01',
  entries: [{ author: 'Sam' }],
  created_at: `2026-12-${day}T10:00:00.123456+00:00`,
  read_at: read ? '2026-12-30T10:00:00+00:00' : null,
});

function setup(rows: Stored[], announced = true) {
  const stored = { rows, failing: false };
  const user = signal<{ id: string } | null>({ id: 'u' });
  const toAnnounce = signal(!announced);
  const live = { version: signal(0), notices: signal(0) };
  const rpc = vi.fn(async (_name: string, { p_until }: { p_until: string }) => {
    if (stored.failing) {
      return { data: null, error: { message: 'offline' } };
    }
    stored.rows = stored.rows.map((r) =>
      r.created_at <= p_until ? { ...r, read_at: r.read_at ?? 'now' } : r,
    );
    return { data: null, error: null };
  });
  const list = {
    order: () => list,
    then: (done: (value: unknown) => unknown) =>
      Promise.resolve({ data: stored.rows, error: null }).then(done),
  };
  const client = {
    from: () => ({
      select: (_columns: string, options?: object) =>
        options
          ? {
              is: async () => ({
                count: stored.rows.filter((r) => !r.read_at).length,
                error: null,
              }),
            }
          : list,
    }),
    rpc,
  };
  const markAnnounced = vi.fn(async () => toAnnounce.set(false));
  TestBed.configureTestingModule({
    providers: [
      { provide: Supabase, useValue: { client } },
      { provide: Auth, useValue: { user } },
      { provide: Live, useValue: live },
      { provide: WhatsNew, useValue: { toAnnounce, markAnnounced } },
    ],
  });
  const notices = TestBed.inject(Notices);
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { notices, stored, user, live, rpc, markAnnounced, settle };
}

describe('Notices', () => {
  it('counts the unread ones, and again when they change', async () => {
    const { notices, stored, live, settle } = setup([row('a', '30'), row('b', '29', true)]);
    await settle();
    expect(notices.unread()).toBe(1);
    stored.rows = [row('c', '31'), ...stored.rows];
    live.notices.set(1);
    await settle();
    expect(notices.unread()).toBe(2);
    // Read on another device while this one was away.
    stored.rows = stored.rows.map((r) => ({ ...r, read_at: 'now' }));
    live.version.set(1);
    await settle();
    expect(notices.unread()).toBe(0);
  });

  it('reads everything on opening, and still tells what was new during the visit', async () => {
    const { notices, stored, rpc, settle } = setup([row('b', '31'), row('a', '30', true)]);
    await settle();
    await notices.load();
    expect(notices.list()?.map((n) => n.id)).toEqual(['b', 'a']);
    expect(rpc).toHaveBeenCalledWith('read_notices', { p_until: stored.rows[0].created_at });
    expect(notices.unread()).toBe(0);
    expect([...notices.fresh()]).toEqual(['b']);

    // Come back to: still new, and nothing more to mark.
    await notices.load();
    expect([...notices.fresh()]).toEqual(['b']);
    expect(rpc).toHaveBeenCalledTimes(1);

    // Opened again from a bell.
    notices.visit();
    await notices.load();
    expect(notices.fresh().size).toBe(0);
  });

  it('keeps the count when marking as read fails', async () => {
    const { notices, stored, settle } = setup([row('a', '30')]);
    stored.failing = true;
    await settle();
    await notices.load();
    expect(notices.list()).toHaveLength(1);
    expect(notices.unread()).toBe(1);
  });

  it('counts a new release as one, until the list is opened', async () => {
    const { notices, markAnnounced, settle } = setup([row('a', '30')], false);
    await settle();
    expect(notices.unread()).toBe(2);
    await notices.load();
    expect(markAnnounced).toHaveBeenCalled();
    expect(notices.freshRelease()).toBe(true);
    expect(notices.unread()).toBe(0);
  });

  it('keeps nothing of an account for the next one', async () => {
    const { notices, user, settle } = setup([row('a', '30')]);
    await settle();
    await notices.load();
    user.set(null);
    await settle();
    expect(notices.list()).toBeNull();
    expect(notices.fresh().size).toBe(0);
    expect(notices.unread()).toBe(0);
  });
});
