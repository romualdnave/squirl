import { TestBed } from '@angular/core/testing';
import {
  DOCUMENT,
  EnvironmentInjector,
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { Household, Households } from './households';
import { Live, liveLoad, liveTables, readPatience, settleDelay } from './live';
import { Supabase } from './supabase';

type Handler = (payload?: unknown) => void;

function fakeClient() {
  const channels: {
    name: string;
    handlers: Map<string, Handler>;
  }[] = [];
  const removed: string[] = [];
  const client = {
    channel(name: string) {
      const entry = { name, handlers: new Map<string, Handler>() } as (typeof channels)[number];
      channels.push(entry);
      const channel = {
        on(type: string, filter: { table?: string }, handler: Handler) {
          entry.handlers.set(filter.table ?? type, handler);
          return channel;
        },
        subscribe() {
          return { name };
        },
      };
      return channel;
    },
    removeChannel: vi.fn(async (channel: { name: string }) => {
      removed.push(channel.name);
      return 'ok';
    }),
  };
  return { client, channels, removed };
}

function household(id: string): Household {
  return { id, name: 'Foyer', createdBy: null, members: [], planned: null };
}

function setup() {
  const fake = fakeClient();
  const load = vi.fn(async () => null);
  TestBed.configureTestingModule({
    providers: [
      { provide: Supabase, useValue: { configured: true, client: fake.client } },
      {
        provide: Households,
        useValue: {
          current: signal<Household | null | undefined>(undefined),
          load,
          reset() {
            this.current.set(undefined);
          },
        },
      },
    ],
  });
  const households = TestBed.inject(Households);
  const live = TestBed.inject(Live);
  return { ...fake, live, households, load };
}

describe('Live', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('listens to every table of the household once it is known', () => {
    const { live, households, channels } = setup();
    TestBed.tick();
    expect(channels).toHaveLength(0);

    households.current.set(household('h1'));
    TestBed.tick();
    expect(channels.map((c) => c.name)).toEqual(['household:h1']);
    expect([...channels[0].handlers.keys()]).toEqual([...liveTables, 'system']);

    // The same household, reloaded: no second channel.
    households.current.set(household('h1'));
    TestBed.tick();
    expect(channels).toHaveLength(1);
    expect(live.version()).toBe(0);
  });

  it('bumps the version once for changes that arrive together', async () => {
    const { live, households, channels, load } = setup();
    households.current.set(household('h1'));
    TestBed.tick();
    const { handlers } = channels[0];

    handlers.get('payments')!();
    handlers.get('lines')!();
    await vi.advanceTimersByTimeAsync(settleDelay - 10);
    expect(live.version()).toBe(0);
    await vi.advanceTimersByTimeAsync(10);
    expect(live.version()).toBe(1);
    expect(load).not.toHaveBeenCalled();

    // A member who joins or leaves: the household is read again first.
    handlers.get('household_members')!();
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(load).toHaveBeenCalledTimes(1);
    expect(live.version()).toBe(2);

    // So does a planned member declared, renamed or removed.
    handlers.get('planned_members')!();
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(load).toHaveBeenCalledTimes(2);
    expect(live.version()).toBe(3);

    // And the household renamed on the other device.
    handlers.get('households')!();
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(load).toHaveBeenCalledTimes(3);
    expect(live.version()).toBe(4);
  });

  it('reads again after each (re)connection and on return to the foreground', async () => {
    const { live, households, channels, load } = setup();
    households.current.set(household('h1'));
    TestBed.tick();

    // Changes stream from the database only from this message on.
    const system = channels[0].handlers.get('system')!;
    system({ extension: 'postgres_changes', status: 'error' });
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(live.version()).toBe(0);
    for (const connections of [1, 2]) {
      system({ extension: 'postgres_changes', status: 'ok' });
      await vi.advanceTimersByTimeAsync(settleDelay);
      expect(live.version()).toBe(connections);
    }

    const document = TestBed.inject(DOCUMENT);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(live.version()).toBe(3);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('stops listening after sign-out', async () => {
    const { live, households, channels, removed } = setup();
    households.current.set(household('h1'));
    TestBed.tick();
    const { handlers } = channels[0];

    households.reset();
    TestBed.tick();
    expect(removed).toEqual(['household:h1']);

    handlers.get('payments')!();
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(settleDelay);
    expect(live.version()).toBe(0);
  });
});

describe('liveLoad', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function screen() {
    const { live } = setup();
    const ends: (() => void)[] = [];
    const reads = vi.fn(() => new Promise<void>((resolve) => ends.push(resolve)));
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const load = runInInjectionContext(injector, () => liveLoad(reads));
    const change = async () => {
      live.version.update((v) => v + 1);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
    };
    const end = async (read: number) => {
      ends[read]();
      await vi.advanceTimersByTimeAsync(0);
    };
    return { reads, load, change, end, injector };
  }

  it('lets the read under way finish, then reads again once', async () => {
    const { reads, load, change, end } = screen();
    void load();
    await change();
    await change();
    expect(reads).toHaveBeenCalledTimes(1);
    await end(0);
    expect(reads).toHaveBeenCalledTimes(2);
    await end(1);
    expect(reads).toHaveBeenCalledTimes(2);

    // Nothing under way: at once.
    await change();
    expect(reads).toHaveBeenCalledTimes(3);
  });

  it('never delays the screen’s own reads, after an entry for instance', async () => {
    const { reads, load, change, end } = screen();
    void load();
    await change();
    void load();
    expect(reads).toHaveBeenCalledTimes(2);

    // The change waits for the latest read too.
    await end(0);
    expect(reads).toHaveBeenCalledTimes(2);
    await end(1);
    expect(reads).toHaveBeenCalledTimes(3);
  });

  it('does not wait forever for a read that never ends', async () => {
    const { reads, load, change } = screen();
    void load();
    await change();
    await vi.advanceTimersByTimeAsync(readPatience - 1);
    expect(reads).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(reads).toHaveBeenCalledTimes(2);
  });

  it('stops with its screen', async () => {
    const { reads, load, change, end, injector } = screen();
    void load();
    await change();
    injector.destroy();
    await end(0);
    expect(reads).toHaveBeenCalledTimes(1);
  });
});
