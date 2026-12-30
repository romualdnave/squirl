import {
  Move,
  balanceOf,
  balancesAt,
  carryDate,
  forecastBalance,
  monthToForecast,
  oldestDate,
  treasuryHistory,
} from './treasury';

function move(id: string, direction: 'in' | 'out', amount: number, occurredOn: string): Move {
  return { id, direction, label: id, amount, occurredOn, source: 'app', createdBy: null };
}

describe('treasury', () => {
  const months = [
    { key: '2026-09', closed: true, delta: -9410 },
    { key: '2026-10', closed: true, delta: 41230 },
    { key: '2026-11', closed: true, delta: 5620 },
    { key: '2026-12', closed: false, delta: 79590 },
  ];
  const moves = [
    move('weekend', 'out', 30000, '2026-11-20'),
    move('gift', 'in', 5000, '2026-12-02'),
  ];

  it('carries the delta of a closed month on the 6th of the next one, once it is closed', () => {
    expect(carryDate('2026-11')).toBe('2026-12-06');
    expect(carryDate('2026-12')).toBe('2027-01-06');
  });

  it('lists carry-overs, moves and the opening balance, newest first', () => {
    const history = treasuryHistory({ amount: 100000, monthKey: null }, months, moves);
    expect(history.map((e) => [e.kind, e.date, e.amount])).toEqual([
      ['carry', '2026-12-06', 5620],
      ['move', '2026-12-02', 5000],
      ['move', '2026-11-20', -30000],
      ['carry', '2026-11-06', 41230],
      ['carry', '2026-10-06', -9410],
      ['opening', null, 100000],
    ]);
    // The open month is not carried over yet.
    expect(balanceOf(history)).toBe(100000 - 9410 + 41230 + 5620 - 30000 + 5000);
  });

  it('starts from the opening month when there is one', () => {
    const history = treasuryHistory({ amount: 20000, monthKey: '2026-11' }, months, moves);
    expect(history.map((e) => e.kind)).toEqual(['carry', 'move', 'move', 'opening']);
    expect(history.at(-1)).toEqual({ kind: 'opening', date: '2026-11-01', amount: 20000 });
    expect(balanceOf(history)).toBe(20000 + 5620 - 30000 + 5000);
  });

  it('leaves out a zero opening balance unless there is nothing else', () => {
    expect(treasuryHistory({ amount: 0, monthKey: null }, [], [])).toEqual([
      { kind: 'opening', date: null, amount: 0 },
    ]);
    expect(treasuryHistory({ amount: 0, monthKey: null }, [], moves).map((e) => e.kind)).toEqual([
      'move',
      'move',
    ]);
  });

  it('tells the day it starts, an undated opening balance aside', () => {
    expect(oldestDate(treasuryHistory({ amount: 100000, monthKey: null }, months, moves))).toBe(
      '2026-10-06',
    );
    expect(oldestDate(treasuryHistory({ amount: 20000, monthKey: '2026-11' }, months, moves))).toBe(
      '2026-11-01',
    );
    expect(oldestDate(treasuryHistory({ amount: 0, monthKey: null }, [], []))).toBeNull();
  });

  it('gives the balance at the end of each month', () => {
    const history = treasuryHistory({ amount: 100000, monthKey: null }, months, moves);
    expect(balancesAt(history, ['2026-09', '2026-10', '2026-11', '2026-12'])).toEqual([
      100000,
      100000 - 9410,
      100000 - 9410 + 41230 - 30000,
      100000 - 9410 + 41230 - 30000 + 5620 + 5000,
    ]);
  });

  it('forecasts the current month from the 20th, until it closes', () => {
    const on = (month: number, day: number) => monthToForecast(new Date(2026, month - 1, day));
    expect(on(12, 19)).toBeNull();
    expect(on(12, 20)).toBe('2026-12');
    expect(on(12, 31)).toBe('2026-12');
    expect(on(1, 1)).toBe('2025-12');
    expect(on(1, 5)).toBe('2025-12');
    expect(on(1, 6)).toBeNull();
  });

  it('adds what the open month leaves to the balance, next month’s moves included', () => {
    const history = treasuryHistory({ amount: 100000, monthKey: null }, months, [
      ...moves,
      move('early', 'out', 1000, '2027-01-02'),
      move('later', 'out', 7000, '2027-02-01'),
    ]);
    const december = 100000 - 9410 + 41230 + 5620 - 30000 + 5000;
    expect(forecastBalance(history, '2026-12', -2500)).toBe(december - 1000 - 2500);
  });
});
