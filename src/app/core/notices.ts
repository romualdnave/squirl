import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Notice as NoticeData } from '../../../supabase/functions/_shared/texts';
import { Auth } from './auth';
import { call } from './call';
import { Live } from './live';
import { Supabase } from './supabase';
import { WhatsNew } from './whats-new';

/** A notification of the member's list. */
export interface Notice extends NoticeData {
  id: string;
  createdAt: string;
}

/**
 * The member's notifications of the last 90 days, whether or not a device
 * received them, and how many are unread, on all their devices. The latest
 * release counts among them.
 */
@Injectable({ providedIn: 'root' })
export class Notices {
  private readonly supabase = inject(Supabase);
  private readonly live = inject(Live);
  private readonly notes = inject(WhatsNew);
  private readonly userId = (() => {
    const auth = inject(Auth);
    return computed(() => auth.user()?.id ?? null);
  })();

  private readonly count = signal(0);
  /** What the bell shows. */
  readonly unread = computed(() => this.count() + (this.notes.toAnnounce() ? 1 : 0));

  /** Latest first; null until loaded. Kept, so that the list shows at once when come back to. */
  readonly list = signal<Notice[] | null>(null);
  /** The ones that were unread when this visit of the list began, or that came during it. */
  readonly fresh = signal<ReadonlySet<string>>(new Set());
  readonly freshRelease = signal(false);

  /** The last count asked for: an older answer is ignored. */
  private asked = 0;

  constructor() {
    effect(() => {
      this.userId();
      untracked(() => {
        this.count.set(0);
        this.list.set(null);
        this.visit();
      });
    });
    effect(() => {
      const id = this.userId();
      this.live.version();
      this.live.notices();
      if (id) {
        untracked(() => void this.recount());
      }
    });
  }

  /** The list is opened from a bell: what was new last time no longer is. */
  visit(): void {
    this.fresh.set(new Set());
    this.freshRelease.set(false);
  }

  /** Reads the list, and marks what it shows as read. */
  async load(): Promise<void> {
    const user = this.userId();
    const rows = await call(
      this.supabase.client
        .from('notices')
        .select('id, type, month, entries, created_at, read_at')
        .order('created_at', { ascending: false })
        .order('id'),
    );
    if (user !== this.userId()) {
      return;
    }
    const unread = rows.filter((row) => !row.read_at).map((row) => String(row.id));
    this.fresh.update((ids) => new Set([...ids, ...unread]));
    this.list.set(
      rows.map((row) => ({
        id: String(row.id),
        type: String(row.type),
        month: row.month === null ? null : String(row.month),
        entries: row.entries as Notice['entries'],
        createdAt: String(row.created_at),
      })),
    );
    if (this.notes.toAnnounce()) {
      this.freshRelease.set(true);
      void this.notes.markAnnounced();
    }
    if (unread.length) {
      // Should it fail, they stay unread and the bell says so.
      const { error } = await this.supabase.client.rpc('read_notices', {
        p_until: rows[0].created_at,
      });
      if (!error) {
        await this.recount();
      }
    }
  }

  private async recount(): Promise<void> {
    const asked = ++this.asked;
    const user = this.userId();
    try {
      const { count, error } = await this.supabase.client
        .from('notices')
        .select('id', { count: 'exact', head: true })
        .is('read_at', null);
      if (!error && asked === this.asked && user === this.userId()) {
        this.count.set(count ?? 0);
      }
    } catch {
      // The bell keeps its last count.
    }
  }
}
