import { SharePayment } from './shares';
import {
  SplitSettings,
  manualStart,
  needsConfirm,
  parsePercent,
  shareChanges,
} from './split-change';

const payment = (userId: string, amount: number): SharePayment => ({
  id: `${userId}${amount}`,
  userId,
  amount,
  paidOn: '2026-12-26',
  createdBy: null,
  moveId: null,
});

/** 1 188 € and 972 €. */
const settings: SplitSettings = {
  budget: 216000,
  mode: 'prorata',
  members: [
    { userId: 'a', income: 275000, manualShare: null },
    { userId: 'b', income: 225000, manualShare: null },
  ],
};
const paid = [payment('b', 97200)];

describe('shareChanges', () => {
  it('says what is left to pay, or paid too much, after an edit', () => {
    const equal = shareChanges(settings, { mode: 'equal' }, paid)!;
    expect(equal.map((c) => [c.share, c.was])).toEqual([
      [108000, 118800],
      [108000, 97200],
    ]);
    expect(equal[0].status).toBeNull();
    expect(equal[1].status).toMatchObject({ state: 'partial', paid: 97200, rest: 10800 });

    const manual = shareChanges(
      settings,
      { mode: 'manual', manual: { userId: 'a', share: 70 } },
      paid,
    )!;
    expect(manual[1].status).toMatchObject({ state: 'over', over: 32400 });
  });

  it('is null while either split is incomplete', () => {
    expect(shareChanges(settings, { income: { userId: 'a', income: null } }, paid)).toBeNull();
    expect(shareChanges(settings, { mode: 'manual' }, paid)).toBeNull();
  });
});

describe('needsConfirm', () => {
  it('asks only once a share is paid and the shares move', () => {
    expect(needsConfirm(settings, { mode: 'equal' }, paid)).toBe(true);
    expect(needsConfirm(settings, { income: { userId: 'b', income: 200000 } }, paid)).toBe(true);
    expect(needsConfirm(settings, { mode: 'equal' }, [])).toBe(false);
    expect(needsConfirm(settings, { income: { userId: 'b', income: 225000 } }, paid)).toBe(false);
    // Paid, then taken back: nothing is paid any more.
    expect(needsConfirm(settings, { mode: 'equal' }, [...paid, payment('b', -97200)])).toBe(false);
  });

  it('asks for the manual mode even when its percentage moves nothing', () => {
    const halves: SplitSettings = { ...settings, mode: 'equal' };
    const edit = { mode: 'manual' as const, manual: { userId: 'a', share: 50 } };
    expect(needsConfirm(halves, edit, paid)).toBe(true);
    expect(needsConfirm(halves, edit, [])).toBe(false);
  });
});

describe('manualStart', () => {
  it('starts from the current percentage, else from half', () => {
    expect(manualStart(settings)).toBe(55);
    const missing = settings.members.map((m) => ({ ...m, income: null }));
    expect(manualStart({ ...settings, members: missing })).toBe(50);
    expect(manualStart({ ...settings, members: missing.slice(0, 1) })).toBe(100);
  });
});

describe('parsePercent', () => {
  it('reads a percentage with a comma, a dot or a sign', () => {
    expect(parsePercent(' 54,216 % ')).toBe(54.22);
    expect(parsePercent('60')).toBe(60);
    expect(parsePercent('')).toBeNull();
    expect(parsePercent('101')).toBeUndefined();
    expect(parsePercent('abc')).toBeUndefined();
  });
});
