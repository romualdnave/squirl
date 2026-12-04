import { Injectable, inject, signal } from '@angular/core';
import { call } from './call';
import { Supabase } from './supabase';

export interface Member {
  userId: string;
  displayName: string;
  joinedAt: string;
}

export interface Household {
  id: string;
  name: string;
  createdBy: string | null;
  members: Member[];
}

export interface InvitePreview {
  householdName: string;
  inviterName: string;
}

interface HouseholdRow {
  id: string;
  name: string;
  created_by: string | null;
  household_members: { user_id: string; display_name: string; joined_at: string }[];
}

/** The signed-in account's household. Row level security returns at most one. */
@Injectable({ providedIn: 'root' })
export class Households {
  private readonly supabase = inject(Supabase);

  /** undefined until loaded, null when the account has no household. */
  readonly current = signal<Household | null | undefined>(undefined);

  async load(): Promise<Household | null> {
    const rows: HouseholdRow[] = await call(
      this.supabase.client
        .from('households')
        .select('id, name, created_by, household_members (user_id, display_name, joined_at)')
        .limit(1),
    );
    const row = rows[0];
    const household = row
      ? {
          id: row.id,
          name: row.name,
          createdBy: row.created_by,
          members: row.household_members
            .map((m) => ({ userId: m.user_id, displayName: m.display_name, joinedAt: m.joined_at }))
            .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt)),
        }
      : null;
    this.current.set(household);
    return household;
  }

  /** The cached household, loaded on first use. */
  async get(): Promise<Household | null> {
    const current = this.current();
    return current === undefined ? this.load() : current;
  }

  async create(name: string, displayName: string, categories: string[]): Promise<void> {
    await call(
      this.supabase.client.rpc('create_household', {
        p_name: name,
        p_display_name: displayName,
        p_categories: categories,
      }),
    );
    await this.load();
  }

  async createInvite(): Promise<string> {
    return (await call(this.supabase.client.rpc('create_invite'))) as string;
  }

  async preview(code: string): Promise<InvitePreview | null> {
    const rows: { household_name: string; inviter_name: string }[] | null = await call(
      this.supabase.client.rpc('invite_preview', { p_code: code }),
    );
    const row = rows?.[0];
    return row ? { householdName: row.household_name, inviterName: row.inviter_name } : null;
  }

  async join(code: string, displayName: string): Promise<void> {
    await call(
      this.supabase.client.rpc('join_household', { p_code: code, p_display_name: displayName }),
    );
    await this.load();
  }

  /** Changes the signed-in member's first name in the household. */
  async rename(userId: string, displayName: string): Promise<void> {
    await call(
      this.supabase.client
        .from('household_members')
        .update({ display_name: displayName })
        .eq('user_id', userId),
    );
    await this.load();
  }

  /** Leaves the household; the last member to leave deletes it with its data. */
  async leave(): Promise<void> {
    await call(this.supabase.client.rpc('leave_household'));
    this.current.set(null);
  }

  /** Forgets the cached household, e.g. on sign-out. */
  reset(): void {
    this.current.set(undefined);
  }
}
