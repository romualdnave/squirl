import { describe, expect, it } from 'vitest';
import { errorMessage } from '../core/errors';
import { moved } from './categories';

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
