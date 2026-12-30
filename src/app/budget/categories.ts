import { Injectable, inject } from '@angular/core';
import { call } from '../core/call';
import { Supabase } from '../core/supabase';
import { Category } from './budget';

/** How much of the past a change to a category touches. */
export interface CategoryUsage {
  /** Months with at least one line in the category. */
  months: number;
  /** Of those, the locked ones. */
  lockedMonths: number;
  /** Lines in the category, all months together (sub-lines aside). */
  lines: number;
}

export interface CategoryItem extends Category {
  usage: CategoryUsage;
}

interface UsageRow {
  category_id: string;
  months: number;
  locked_months: number;
  lines: number;
}

const noUsage: CategoryUsage = { months: 0, lockedMonths: 0, lines: 0 };

/** The ids in their new order once the category at `index` moves by `delta` (−1 up, +1 down). */
export function moved(ids: readonly string[], index: number, delta: -1 | 1): string[] {
  const target = index + delta;
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) {
    return [...ids];
  }
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/**
 * The categories (in the household's order) in the order a member chose. Those
 * missing from it, added since, come last.
 */
export function inOrder<T extends { id: string }>(
  categories: readonly T[],
  ids: readonly string[],
): T[] {
  const rank = new Map(ids.map((id, index) => [id, index]));
  const rankOf = (c: T) => rank.get(c.id) ?? ids.length;
  return [...categories].sort((a, b) => rankOf(a) - rankOf(b));
}

/**
 * Whether another category has this name, compared as the database does (its
 * index `categories_name_unique`): ignoring case and outer spaces. `except` is
 * the category being renamed.
 */
export function nameTaken(
  name: string,
  categories: readonly Category[],
  except: string | null = null,
): boolean {
  const same = (value: string) => value.trim().toLowerCase();
  return categories.some((c) => c.id !== except && same(c.name) === same(name));
}

/** The household's categories, shared by every month; their order is each member's own. */
@Injectable({ providedIn: 'root' })
export class Categories {
  private readonly supabase = inject(Supabase);

  private get db() {
    return this.supabase.client;
  }

  /** The categories in the member's order. */
  async ordered(): Promise<Category[]> {
    const [categories, order] = await Promise.all([
      call(this.db.from('categories').select('id, name, position').order('position')),
      call(this.db.from('category_orders').select('category_ids').maybeSingle()),
    ]);
    const ids = (order as { category_ids: string[] } | null)?.category_ids ?? [];
    return inOrder(categories as Category[], ids);
  }

  /** The categories in the member's order, each with its usage. */
  async list(): Promise<CategoryItem[]> {
    const [categories, usage] = await Promise.all([
      this.ordered(),
      call(this.db.rpc('category_usage')),
    ]);
    const byId = new Map(
      (usage as UsageRow[]).map((u) => [
        u.category_id,
        { months: u.months, lockedMonths: u.locked_months, lines: u.lines },
      ]),
    );
    return categories.map((c) => ({ ...c, usage: byId.get(c.id) ?? noUsage }));
  }

  /** Adds a category at the end of the list. */
  async add(householdId: string, name: string, position: number): Promise<void> {
    await call(
      this.db.from('categories').insert({ household_id: householdId, name: name.trim(), position }),
    );
  }

  async rename(id: string, name: string): Promise<void> {
    await call(this.db.from('categories').update({ name: name.trim() }).eq('id', id));
  }

  /** Saves the member's order of the categories, given by their ids. */
  async reorder(ids: string[]): Promise<void> {
    await call(this.db.rpc('save_category_order', { p_ids: ids }));
  }

  /** Deletes a category; its lines, in every month, move to `target` (null: no category). */
  async remove(id: string, target: string | null): Promise<void> {
    await call(this.db.rpc('delete_category', { p_id: id, p_target: target }));
  }
}
