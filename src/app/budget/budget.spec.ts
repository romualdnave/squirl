import {
  Line,
  Payment,
  buildLines,
  expectedDelta,
  groupByCategory,
  isSettled,
  matchesFilter,
  monthTotals,
  statusOf,
  toMarkAllPaid,
  today,
} from './budget';

function line(id: string, budget: number, extra: Partial<Line> = {}): Line {
  return {
    id,
    parentId: null,
    categoryId: null,
    label: id,
    kind: 'charge',
    budget,
    comment: null,
    position: 0,
    recurring: true,
    settled: false,
    ...extra,
  };
}

let paymentId = 0;
function pay(lineId: string, amount: number, paidOn = '2026-12-01'): Payment {
  return { id: `p${++paymentId}`, lineId, amount, paidOn, label: null, createdBy: null };
}

describe('statusOf', () => {
  it.each([
    [0, 0, 'none'],
    [1500, 0, 'todo'],
    [1500, -200, 'todo'],
    [40000, 26240, 'partial'],
    [4500, 4500, 'paid'],
    [105000, 106640, 'over'],
    [0, 7908, 'unbudgeted'],
    [0, -500, 'unbudgeted'],
  ] as const)('budget %d, paid %d → %s', (budget, paid, status) => {
    expect(statusOf(budget, paid)).toBe(status);
  });

  it.each([
    [54500, 52000, 'paid'],
    [54500, 0, 'paid'],
    [54500, -4000, 'paid'],
    [54500, 60000, 'over'],
    [0, 0, 'none'],
  ] as const)('declared paid: budget %d, paid %d → %s', (budget, paid, status) => {
    expect(statusOf(budget, paid, true)).toBe(status);
  });

  it('counts paid, over, unbudgeted and empty lines as settled', () => {
    expect(['none', 'paid', 'over', 'unbudgeted'].every((s) => isSettled(s as never))).toBe(true);
    expect(isSettled('todo')).toBe(false);
    expect(isSettled('partial')).toBe(false);
  });
});

describe('buildLines', () => {
  const lines = [
    line('loans', 999999, { position: 0 }),
    line('main', 87000, { parentId: 'loans', position: 0 }),
    line('insurance', 2200, { parentId: 'loans', position: 1 }),
    line('groceries', 40000, { kind: 'envelope', position: 1 }),
    line('water', 1500, { position: 2 }),
  ];
  const payments = [
    pay('main', 87000),
    pay('insurance', 2040, '2026-12-05'),
    pay('insurance', 1800, '2026-12-05'),
    pay('groceries', 13470, '2026-12-03'),
    pay('groceries', 3150, '2026-12-02'),
    pay('groceries', -500, '2026-12-04'),
  ];
  const views = buildLines(lines, payments);

  it('keeps top-level lines in order, with their sub-lines', () => {
    expect(views.map((v) => v.line.id)).toEqual(['loans', 'groceries', 'water']);
    expect(views[0].children.map((c) => c.line.id)).toEqual(['main', 'insurance']);
  });

  it('sums the sub-lines and ignores the budget of their line', () => {
    expect(views[0]).toMatchObject({ budget: 89200, paid: 90840, delta: -1640, status: 'over' });
  });

  it('flags a sub-line over budget', () => {
    expect(views[0].childOver).toBe(true);
    expect(views[0].children[1].status).toBe('over');
  });

  it('subtracts refunds from what was paid and sorts payments newest first', () => {
    expect(views[1]).toMatchObject({ paid: 16120, delta: 23880, status: 'partial' });
    expect(views[1].payments.map((p) => p.paidOn)).toEqual([
      '2026-12-04',
      '2026-12-03',
      '2026-12-02',
    ]);
  });

  it('computes the month like the sheet: receipts reduce what was paid', () => {
    const totals = monthTotals(views, [
      { id: 'r', label: 'Health refund', amount: 8000, receivedOn: '2026-12-10' },
    ]);
    expect(totals).toEqual({
      budget: 89200 + 40000 + 1500,
      paidLines: 90840 + 16120,
      receipts: 8000,
      paid: 90840 + 16120 - 8000,
      delta: 89200 + 40000 + 1500 - (90840 + 16120 - 8000),
      lines: 3,
      settled: 1,
      todo: 2,
      over: 1,
    });
  });

  it('filters lines to pay and lines over budget', () => {
    expect(views.filter((v) => matchesFilter(v, 'todo')).map((v) => v.line.id)).toEqual([
      'groceries',
      'water',
    ]);
    expect(views.filter((v) => matchesFilter(v, 'over')).map((v) => v.line.id)).toEqual(['loans']);
  });

  it('expects no payment on a catch-up line: it is settled and never to pay', () => {
    const [view] = buildLines([line('catchup', 4520, { kind: 'catchup' })], []);
    expect(view.status).toBe('catchup');
    expect(isSettled(view.status)).toBe(true);
    expect(monthTotals([view], []).budget).toBe(4520);
  });

  it('leaves the filters and the count once declared paid, with what is left kept', () => {
    const views = buildLines(
      [line('nanny', 54500, { settled: true })],
      [pay('nanny', 48000), pay('nanny', 4000)],
    );
    expect(views[0]).toMatchObject({ status: 'paid', paid: 52000, delta: 2500 });
    expect(matchesFilter(views[0], 'todo')).toBe(false);
    expect(monthTotals(views, [])).toMatchObject({ settled: 1, todo: 0, delta: 2500 });
  });

  it('never takes an envelope as declared paid', () => {
    const lines = [line('food', 40000, { kind: 'envelope', settled: true })];
    expect(buildLines(lines, [pay('food', 100)])[0].status).toBe('partial');
  });

  it('is paid under budget once each sub-line is', () => {
    const lines = (settled: boolean) => [
      line('loans', 0),
      line('main', 87000, { parentId: 'loans' }),
      line('insurance', 2200, { parentId: 'loans', position: 1, settled }),
    ];
    const payments = [pay('main', 87000), pay('insurance', 2000)];
    expect(buildLines(lines(false), payments)[0].status).toBe('partial');
    expect(buildLines(lines(true), payments)[0]).toMatchObject({ status: 'paid', delta: 200 });
  });

  it('treats a line whose sub-lines are all paid exactly as paid even if one is over', () => {
    const [view] = buildLines(
      [
        line('l', 0),
        line('a', 1000, { parentId: 'l' }),
        line('b', 1000, { parentId: 'l', position: 1 }),
      ],
      [pay('a', 1200), pay('b', 800)],
    );
    expect(view.status).toBe('paid');
    expect(view.childOver).toBe(true);
    expect(matchesFilter(view, 'over')).toBe(true);
  });
});

describe('groupByCategory', () => {
  it('follows the order given, skips empty ones and lists lines without category last', () => {
    const views = buildLines(
      [
        line('rent', 100000, { categoryId: 'home' }),
        line('loose', 500),
        line('food', 40000, { categoryId: 'daily' }),
        line('orphan', 100, { categoryId: 'deleted' }),
      ],
      [],
    );
    const groups = groupByCategory(views, [
      { id: 'home', name: 'Housing', position: 1 },
      { id: 'daily', name: 'Daily life', position: 0 },
      { id: 'kids', name: 'Children', position: 2 },
    ]);
    expect(groups.map((g) => [g.category?.name ?? null, g.budget])).toEqual([
      ['Housing', 100000],
      ['Daily life', 40000],
      [null, 600],
    ]);
  });
});

describe('expectedDelta', () => {
  const receipt = { id: 'r', label: 'r', amount: 3500, receivedOn: '2026-12-04' };

  it('takes what is left to pay as spent: only overruns and receipts count', () => {
    const lines = buildLines(
      [line('nanny', 38000), line('groceries', 60000), line('outings', 12000), line('extra', 0)],
      [pay('groceries', 44000), pay('outings', 17000), pay('extra', 1000)],
    );
    expect(expectedDelta(lines, [receipt])).toBe(-5000 - 1000 + 3500);
  });

  it('counts an overrun on a sub-line, even when another still has room', () => {
    const lines = buildLines(
      [line('a', 0), line('a1', 5000, { parentId: 'a' }), line('a2', 5000, { parentId: 'a' })],
      [pay('a1', 6000)],
    );
    expect(expectedDelta(lines, [])).toBe(-1000);
  });

  it('counts a catch-up in full: no payment is expected on it', () => {
    const lines = buildLines([line('c', 24380, { kind: 'catchup' }), line('a', 100)], []);
    expect(expectedDelta(lines, [])).toBe(24380);
  });
});

describe('toMarkAllPaid', () => {
  it('pays the budget of each sub-line without a payment', () => {
    const [view] = buildLines(
      [
        line('loans', 0),
        line('main', 87000, { parentId: 'loans', position: 0 }),
        line('works', 9000, { parentId: 'loans', position: 1 }),
        line('insurance', 2200, { parentId: 'loans', position: 2 }),
        line('empty', 0, { parentId: 'loans', position: 3 }),
        line('fees', 3000, { parentId: 'loans', position: 4, settled: true }),
      ],
      [pay('insurance', 1000)],
    );
    expect(toMarkAllPaid(view)).toEqual([
      { lineId: 'main', amount: 87000 },
      { lineId: 'works', amount: 9000 },
    ]);
  });
});

describe('today', () => {
  it('writes the local date', () => {
    expect(today(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
