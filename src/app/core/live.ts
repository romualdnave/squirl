import { DOCUMENT, Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Households } from './households';
import { Supabase } from './supabase';

/** The tables of a household's data, in the realtime publication (see the schema). */
export const liveTables = [
  'households',
  'household_members',
  'planned_members',
  'categories',
  'months',
  'month_members',
  'lines',
  'payments',
  'receipts',
  'treasury_moves',
  'share_payments',
  'notices',
] as const;

/** Tables shown by the household itself (name, members): it is read again on a change. */
const householdTables = new Set<string>(['households', 'household_members', 'planned_members']);

/** Changes that arrive within this delay (ms) lead to a single reload. */
export const settleDelay = 300;

/**
 * Keeps the two members' devices in step. It listens to the database changes
 * that row level security lets the account see, and to the app coming back to
 * the foreground or online, then bumps `version`: the open screen reloads (see
 * `reloadOnChange`).
 */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly supabase = inject(Supabase);
  private readonly households = inject(Households);
  private readonly document = inject(DOCUMENT);

  /** Goes up each time the household's data may have changed elsewhere. */
  readonly version = signal(0);

  /** Goes up when the member's notifications change: only the bell and their list follow it. */
  readonly notices = signal(0);

  private householdId: string | null = null;
  private channel: RealtimeChannel | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private membersChanged = false;

  constructor() {
    effect(() => {
      const id = this.households.current()?.id ?? null;
      untracked(() => this.watch(id));
    });
    this.document.addEventListener('visibilitychange', () => {
      if (this.document.visibilityState === 'visible') {
        this.changed(true);
      }
    });
    this.document.defaultView?.addEventListener('online', () => this.changed(true));
  }

  /** Listens to the given household's changes, or to none. */
  watch(householdId: string | null): void {
    if (householdId === this.householdId) {
      return;
    }
    this.stop();
    this.householdId = householdId;
    if (!householdId) {
      return;
    }
    let channel = this.supabase.client.channel(`household:${householdId}`);
    for (const table of liveTables) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () =>
        table === 'notices'
          ? this.notices.update((v) => v + 1)
          : this.changed(householdTables.has(table)),
      );
    }
    // Changes are streamed only once the database side is ready: read again
    // then, and after each (re)connection, which may follow missed changes.
    channel = channel.on('system', {}, (message: { extension?: string; status?: string }) => {
      if (message.extension === 'postgres_changes' && message.status === 'ok') {
        this.changed(true);
      }
    });
    this.channel = channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        this.changed(true);
      }
    });
  }

  private stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.membersChanged = false;
    if (this.channel) {
      void this.supabase.client.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private changed(members: boolean): void {
    if (!this.householdId) {
      return;
    }
    this.membersChanged ||= members;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => void this.flush(), settleDelay);
  }

  private async flush(): Promise<void> {
    this.timer = null;
    if (this.membersChanged) {
      this.membersChanged = false;
      await this.households.load().catch(() => null);
    }
    this.version.update((v) => v + 1);
  }
}

/**
 * Calls `reload` each time the household's data may have changed on the other
 * device. To call in a component's injection context.
 */
export function reloadOnChange(reload: () => unknown): void {
  const live = inject(Live);
  const start = untracked(live.version);
  effect(() => {
    if (live.version() !== start) {
      untracked(() => void reload());
    }
  });
}
