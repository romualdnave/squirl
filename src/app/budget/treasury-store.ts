import { Injectable, inject } from '@angular/core';
import { call } from '../core/call';
import { toCents, toEuros } from '../core/money';
import { Supabase } from '../core/supabase';
import { dateToKey } from './month-key';
import { Direction, Move, Opening } from './treasury';

/** What a form gives to create or change a move. Amount in cents. */
export interface MoveDraft {
  direction: Direction;
  label: string;
  amount: number;
  occurredOn: string;
}

interface MoveRow {
  id: string;
  direction: Direction;
  label: string;
  amount: number;
  occurred_on: string;
  source: 'app' | 'import';
  created_by: string | null;
}

const moveColumns = 'id, direction, label, amount, occurred_on, source, created_by';

function toMove(row: MoveRow): Move {
  return {
    id: row.id,
    direction: row.direction,
    label: row.label,
    amount: toCents(row.amount),
    occurredOn: row.occurred_on,
    source: row.source,
    createdBy: row.created_by,
  };
}

/** The household's shared treasury, read and written under row level security. */
@Injectable({ providedIn: 'root' })
export class TreasuryStore {
  private readonly supabase = inject(Supabase);

  private get db() {
    return this.supabase.client;
  }

  /** The balance as the database computes it, in cents. */
  async balance(): Promise<number> {
    const row: { balance: number } | null = await call(
      this.db.from('household_treasury').select('balance').maybeSingle(),
    );
    return toCents(row?.balance ?? 0);
  }

  async opening(): Promise<Opening> {
    const row: { treasury_opening: number; treasury_opening_month: string | null } | null =
      await call(
        this.db.from('households').select('treasury_opening, treasury_opening_month').maybeSingle(),
      );
    return {
      amount: toCents(row?.treasury_opening ?? 0),
      monthKey: row?.treasury_opening_month ? dateToKey(row.treasury_opening_month) : null,
    };
  }

  /** Every move, or those dated between two days included ("2026-12-01"). */
  async moves(from?: string, to?: string): Promise<Move[]> {
    let query = this.db.from('treasury_moves').select(moveColumns);
    if (from) query = query.gte('occurred_on', from);
    if (to) query = query.lte('occurred_on', to);
    const rows: MoveRow[] = await call(
      query.order('occurred_on', { ascending: false }).order('created_at', { ascending: false }),
    );
    return rows.map(toMove);
  }

  async add(householdId: string, draft: MoveDraft): Promise<void> {
    await call(
      this.db.from('treasury_moves').insert({
        household_id: householdId,
        direction: draft.direction,
        label: draft.label,
        amount: toEuros(draft.amount),
        occurred_on: draft.occurredOn,
      }),
    );
  }

  async update(id: string, draft: MoveDraft): Promise<void> {
    await call(
      this.db
        .from('treasury_moves')
        .update({
          direction: draft.direction,
          label: draft.label,
          amount: toEuros(draft.amount),
          occurred_on: draft.occurredOn,
        })
        .eq('id', id),
    );
  }

  async remove(id: string): Promise<void> {
    await call(this.db.from('treasury_moves').delete().eq('id', id));
  }
}
