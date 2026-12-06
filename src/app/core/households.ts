import { Injectable, inject, signal } from '@angular/core';
import { call } from './call';
import { Supabase } from './supabase';

export interface Member {
  userId: string;
  displayName: string;
  joinedAt: string;
  /** The planned member: declared by first name, not signed up yet. */
  planned?: true;
}

/** The second member, declared before being invited. */
export interface PlannedMember {
  /** Placeholder id, used for their incomes until someone takes the place. */
  id: string;
  displayName: string;
}

export interface Household {
  id: string;
  name: string;
  createdBy: string | null;
  members: Member[];
  planned: PlannedMember | null;
}

/** The household's valid invitation. */
export interface Invite {
  code: string;
  /** ISO timestamp. */
  expiresAt: string;
}

export interface InvitePreview {
  householdName: string;
  inviterName: string;
  /** The planned member's first name, whose place the newcomer takes. */
  plannedName: string | null;
  /** Months of budget, and the first and last ones ("2026-12"). */
  months: number;
  firstMonth: string | null;
  lastMonth: string | null;
  /** The months whose incomes are entered for the planned member. */
  incomeFirst: string | null;
  incomeLast: string | null;
}

interface PlannedRow {
  id: string;
  display_name: string;
}

interface HouseholdRow {
  id: string;
  name: string;
  created_by: string | null;
  household_members: { user_id: string; display_name: string; joined_at: string }[];
  planned_members: PlannedRow | PlannedRow[] | null;
}

interface PreviewRow {
  household_name: string;
  inviter_name: string;
  planned_name: string | null;
  months: number;
  first_month: string | null;
  last_month: string | null;
  income_first: string | null;
  income_last: string | null;
}

/** The members the split counts: the members, then the planned member if any. */
export function splitMembers(household: Household | null | undefined): Member[] {
  if (!household) {
    return [];
  }
  const members = [...household.members].sort((a, b) => a.joinedAt.localeCompare(b.joinedAt));
  const planned = household.planned;
  return planned && members.length < 2
    ? [
        ...members,
        { userId: planned.id, displayName: planned.displayName, joinedAt: '', planned: true },
      ]
    : members;
}

/** "2026-12-01" → "2026-12". */
function monthOf(date: string | null): string | null {
  return date ? date.slice(0, 7) : null;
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
        .select(
          'id, name, created_by, household_members (user_id, display_name, joined_at), planned_members (id, display_name)',
        )
        .limit(1),
    );
    const row = rows[0];
    const planned = [row?.planned_members ?? []].flat()[0];
    const household = row
      ? {
          id: row.id,
          name: row.name,
          createdBy: row.created_by,
          members: row.household_members
            .map((m) => ({ userId: m.user_id, displayName: m.display_name, joinedAt: m.joined_at }))
            .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt)),
          planned: planned ? { id: planned.id, displayName: planned.display_name } : null,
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

  /** Creates the household; `plannedName`, if given, declares the second member. */
  async create(
    name: string,
    displayName: string,
    categories: string[],
    plannedName = '',
  ): Promise<void> {
    await call(
      this.supabase.client.rpc('create_household', {
        p_name: name,
        p_display_name: displayName,
        p_categories: categories,
        p_planned_name: plannedName.trim() || null,
      }),
    );
    await this.load();
  }

  /** Declares the planned member, or renames them. */
  async plan(displayName: string): Promise<void> {
    await call(this.supabase.client.rpc('plan_member', { p_display_name: displayName.trim() }));
    await this.load();
  }

  /** Removes the planned member. */
  async unplan(): Promise<void> {
    await call(this.supabase.client.rpc('unplan_member'));
    await this.load();
  }

  /** The household's valid invitation, if any. */
  async invite(): Promise<Invite | null> {
    const rows: { code: string; expires_at: string }[] = await call(
      this.supabase.client
        .from('invites')
        .select('code, expires_at')
        .is('used_at', null)
        .is('declined_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1),
    );
    const row = rows[0];
    return row ? { code: row.code, expiresAt: row.expires_at } : null;
  }

  /** Creates an invitation; the previous unused one stops working. */
  async createInvite(): Promise<Invite> {
    const code = (await call(this.supabase.client.rpc('create_invite'))) as string;
    return (
      (await this.invite()) ?? { code, expiresAt: new Date(Date.now() + 48 * 3600e3).toISOString() }
    );
  }

  /** Cancels the household's invitation: its link stops working. */
  async cancelInvite(): Promise<void> {
    await call(this.supabase.client.from('invites').delete().is('used_at', null));
  }

  /** When the invited person last declined, if no valid invitation came after (ISO timestamp). */
  async declinedAt(): Promise<string | null> {
    const rows: { declined_at: string }[] = await call(
      this.supabase.client
        .from('invites')
        .select('declined_at')
        .not('declined_at', 'is', null)
        .order('declined_at', { ascending: false })
        .limit(1),
    );
    return rows[0]?.declined_at ?? null;
  }

  /** Declines an invitation, signed in or not: the code stops working for everyone. */
  async decline(code: string): Promise<void> {
    await call(this.supabase.client.rpc('decline_invite', { p_code: code }));
  }

  async preview(code: string): Promise<InvitePreview | null> {
    const rows: PreviewRow[] | null = await call(
      this.supabase.client.rpc('invite_preview', { p_code: code }),
    );
    const row = rows?.[0];
    return row
      ? {
          householdName: row.household_name,
          inviterName: row.inviter_name,
          plannedName: row.planned_name,
          months: row.months ?? 0,
          firstMonth: monthOf(row.first_month),
          lastMonth: monthOf(row.last_month),
          incomeFirst: monthOf(row.income_first),
          incomeLast: monthOf(row.income_last),
        }
      : null;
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

  /** Renames the household; either member may. */
  async renameHousehold(name: string): Promise<void> {
    const id = this.current()?.id;
    if (!id) {
      return;
    }
    await call(this.supabase.client.from('households').update({ name }).eq('id', id));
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
