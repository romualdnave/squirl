import { shareEntry } from './share-entry';
import { SharePayment } from './shares';

function paid(userId: string, amount: number): SharePayment {
  return { id: userId, userId, amount, paidOn: '2027-01-02', createdBy: userId, moveId: null };
}

describe('shareEntry', () => {
  const alex = { userId: 'alex', income: 275000, manualShare: null };
  const sam = { userId: 'sam', income: 225000, manualShare: null };
  // 1 188 € and 972 €.
  const base = {
    budget: 216000,
    mode: 'prorata' as const,
    members: [alex, sam],
    payments: [] as SharePayment[],
    source: 'app' as const,
    closed: false,
  };

  it('asks for the missing incomes', () => {
    expect(shareEntry({ ...base, members: [alex, { ...sam, income: null }] })).toEqual({
      state: 'incomplete',
      mode: 'prorata',
      missing: ['sam'],
    });
  });

  it('asks for the manual percentage', () => {
    expect(shareEntry({ ...base, mode: 'manual' })).toEqual({
      state: 'incomplete',
      mode: 'manual',
      missing: [],
    });
  });

  it('adds up what is left to pay', () => {
    expect(shareEntry({ ...base, payments: [paid('sam', 90000)] })).toEqual({
      state: 'due',
      amount: 125800 + 200,
      rests: [
        { userId: 'alex', rest: 118800 },
        { userId: 'sam', rest: 7200 },
      ],
    });
  });

  it('says what is left before what was paid too much', () => {
    const entry = shareEntry({ ...base, payments: [paid('alex', 120000), paid('sam', 90000)] });
    expect(entry).toEqual({ state: 'due', amount: 7200, rests: [{ userId: 'sam', rest: 7200 }] });
  });

  it('is paid, or paid too much', () => {
    expect(shareEntry({ ...base, payments: [paid('alex', 118800), paid('sam', 97200)] })).toEqual({
      state: 'paid',
    });
    expect(shareEntry({ ...base, payments: [paid('alex', 120000), paid('sam', 97200)] })).toEqual({
      state: 'over',
      amount: 1200,
    });
  });

  it('asks nothing of a member alone, of an import, of an empty or of a closed month', () => {
    expect(shareEntry({ ...base, members: [alex] }).state).toBe('plain');
    expect(shareEntry({ ...base, source: 'import' }).state).toBe('plain');
    expect(shareEntry({ ...base, budget: 0 }).state).toBe('plain');
    expect(shareEntry({ ...base, closed: true }).state).toBe('plain');
    expect(shareEntry({ ...base, closed: true, mode: 'manual' }).state).toBe('plain');
  });
});
