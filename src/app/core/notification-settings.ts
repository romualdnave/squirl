import { Injectable, inject, signal } from '@angular/core';
import { call } from './call';
import { Supabase } from './supabase';

/** The kinds of notifications a member can turn off, for all their devices (spec §12.4). */
export type Topic =
  | 'member_joined'
  | 'operation'
  | 'month_prepared'
  | 'income'
  | 'share'
  | 'month_closed'
  | 'share_paid';

/** In the order of the settings screen. */
export const topics: readonly Topic[] = [
  'member_joined',
  'operation',
  'month_prepared',
  'income',
  'share',
  'month_closed',
  'share_paid',
];

/** The muted topics once one is turned on or off. */
export function toggled(muted: readonly Topic[], topic: Topic, on: boolean): Topic[] {
  const rest = muted.filter((t) => t !== topic);
  return on ? rest : [...rest, topic];
}

@Injectable({ providedIn: 'root' })
export class NotificationSettings {
  private readonly supabase = inject(Supabase);

  /** The topics turned off; none until loaded. */
  readonly muted = signal<Topic[]>([]);

  async load(): Promise<void> {
    const rows = (await call(
      this.supabase.client.from('notification_settings').select('muted'),
    )) as { muted: Topic[] }[];
    this.muted.set(rows[0]?.muted ?? []);
  }

  async set(topic: Topic, on: boolean): Promise<void> {
    const muted = (await call(
      this.supabase.client.rpc('set_notification_muted', {
        p_muted: toggled(this.muted(), topic, on),
      }),
    )) as Topic[];
    this.muted.set(muted);
  }
}
