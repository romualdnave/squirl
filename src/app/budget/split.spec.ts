import { SplitMember, split } from './split';

function member(
  userId: string,
  income: number | null,
  manualShare: number | null = null,
): SplitMember {
  return { userId, income, manualShare };
}

describe('split', () => {
  it('splits by income, rounding to the cent with the rest to the last member', () => {
    const parts = split(258900, 'prorata', [member('a', 240000), member('b', 185000)]);
    expect(parts?.map((p) => p.share)).toEqual([146202, 112698]);
    expect(parts?.[0].coefficient).toBeCloseTo(0.5647, 4);
    expect(parts!.reduce((sum, p) => sum + p.share, 0)).toBe(258900);
  });

  it('is incomplete while an income is missing or all are zero', () => {
    expect(split(1000, 'prorata', [member('a', 2000), member('b', null)])).toBeNull();
    expect(split(1000, 'prorata', [member('a', 0), member('b', 0)])).toBeNull();
  });

  it('accepts a zero income next to another one', () => {
    expect(
      split(1000, 'prorata', [member('a', 0), member('b', 3000)])?.map((p) => p.share),
    ).toEqual([0, 1000]);
  });

  it('splits in halves, with the odd cent to the last member', () => {
    expect(
      split(1001, 'equal', [member('a', null), member('b', null)])?.map((p) => p.share),
    ).toEqual([501, 500]);
  });

  it('gives everything to a member alone', () => {
    expect(split(1001, 'equal', [member('a', null)])?.map((p) => p.share)).toEqual([1001]);
    expect(split(1001, 'manual', [member('a', null, 40)])?.map((p) => p.share)).toEqual([1001]);
  });

  it('uses the manual percentage of one member and gives the rest to the other', () => {
    expect(
      split(10000, 'manual', [member('a', null), member('b', null, 30)])?.map((p) => p.share),
    ).toEqual([7000, 3000]);
    expect(
      split(10000, 'manual', [member('a', null, 60.5), member('b', null, 10)])?.map((p) => p.share),
    ).toEqual([6050, 3950]);
    expect(split(10000, 'manual', [member('a', null), member('b', null)])).toBeNull();
  });

  it('has nothing to split without members', () => {
    expect(split(1000, 'equal', [])).toBeNull();
  });
});
