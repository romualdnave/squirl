import { describe, expect, it } from 'vitest';
import { errorMessage } from '../core/errors';
import { inOrder, moved, nameTaken } from './categories';

describe('moved', () => {
  const ids = ['a', 'b', 'c'];

  it('moves a category up or down by one place', () => {
    expect(moved(ids, 2, -1)).toEqual(['a', 'c', 'b']);
    expect(moved(ids, 0, 1)).toEqual(['b', 'a', 'c']);
  });

  it('leaves the order as it is past either end', () => {
    expect(moved(ids, 0, -1)).toEqual(ids);
    expect(moved(ids, 2, 1)).toEqual(ids);
    expect(moved(ids, 5, -1)).toEqual(ids);
  });

  it('returns a new array', () => {
    expect(moved(ids, 1, 1)).not.toBe(ids);
  });
});

describe('inOrder', () => {
  const categories = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const ids = (order: string[]) => inOrder(categories, order).map((c) => c.id);

  it('follows the member’s order', () => {
    expect(ids(['c', 'a', 'b'])).toEqual(['c', 'a', 'b']);
  });

  it('keeps the household’s order until the member has one', () => {
    expect(ids([])).toEqual(['a', 'b', 'c']);
  });

  it('puts categories added since last, and ignores deleted ones', () => {
    expect(ids(['gone', 'c'])).toEqual(['c', 'a', 'b']);
  });
});

describe('nameTaken', () => {
  const categories = [
    { id: 'a', name: 'Logement', position: 0 },
    { id: 'b', name: 'Épargne', position: 1 },
  ];

  it('ignores case and outer spaces, like the database', () => {
    expect(nameTaken(' logement ', categories)).toBe(true);
    expect(nameTaken('ÉPARGNE', categories)).toBe(true);
    expect(nameTaken('Epargne', categories)).toBe(false);
    expect(nameTaken('Loge', categories)).toBe(false);
    expect(nameTaken('', categories)).toBe(false);
  });

  it('lets a category keep its own name', () => {
    expect(nameTaken('logement', categories, 'a')).toBe(false);
    expect(nameTaken('logement', categories, 'b')).toBe(true);
  });
});

describe('a name already used', () => {
  it('reads as such', () => {
    expect(
      errorMessage({
        code: '23505',
        message: 'duplicate key value violates unique constraint "categories_name_unique"',
      }),
    ).toBe('error.categoryExists');
  });

  it('is not confused with other duplicates', () => {
    expect(
      errorMessage({ code: '23505', message: 'duplicate key "months_household_id_month_key"' }),
    ).toBe('error.generic');
  });
});
