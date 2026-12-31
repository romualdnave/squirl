import { Line, buildLines } from './budget';
import { budgetChange, preparePlan } from './prepare';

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

const home = { id: 'home', name: 'Housing', position: 0 };
const food = { id: 'food', name: 'Food', position: 1 };

describe('preparePlan', () => {
  it('puts commented lines first, the others by category, one-off lines apart', () => {
    const plan = preparePlan(
      [
        line('groceries', 40000, { categoryId: 'food' }),
        line('power', 8000, { categoryId: 'home', position: 1, comment: 'New price' }),
        line('loan', 0, { categoryId: 'home' }),
        line('insurance', 4000, { parentId: 'loan', position: 1 }),
        line('capital', 60000, { parentId: 'loan' }),
        line('gift', 5000, { categoryId: 'food', recurring: false }),
        line('catch-up', 1000, { kind: 'catchup', recurring: false }),
      ],
      [home, food],
    );
    expect(plan.commented.map((i) => i.line.id)).toEqual(['power']);
    expect(plan.groups.map((g) => [g.category?.id, g.items.map((i) => i.line.id)])).toEqual([
      ['home', ['capital', 'insurance']],
      ['food', ['groceries']],
    ]);
    expect(plan.groups[0].items[0].parent?.id).toBe('loan');
    expect(plan.oneOffs.map((o) => [o.line.id, o.budget])).toEqual([['gift', 5000]]);
  });

  it('shows the comment of a line with sub-lines without a budget to enter', () => {
    const plan = preparePlan(
      [
        line('loan', 0, { comment: 'Yearly fee' }),
        line('capital', 60000, { parentId: 'loan' }),
        line('fee', 100, { parentId: 'loan', position: 1, comment: 'Once a year' }),
      ],
      [],
    );
    expect(plan.commented.map((i) => [i.line.id, i.editable])).toEqual([
      ['loan', false],
      ['fee', true],
    ]);
    expect(plan.groups.flatMap((g) => g.items).map((i) => i.line.id)).toEqual(['capital']);
  });

  it('takes a one-off line back with its sub-lines', () => {
    const [trip] = preparePlan(
      [
        line('trip', 0, { recurring: false }),
        line('train', 9000, { parentId: 'trip' }),
        line('hotel', 21000, { parentId: 'trip', position: 1 }),
      ],
      [],
    ).oneOffs;
    expect(trip.budget).toBe(30000);
    expect(trip.items.map((i) => i.line.id)).toEqual(['train', 'hotel']);
  });
});

describe('budgetChange', () => {
  const change = (lines: Line[]) => budgetChange(buildLines(lines, [])[0]);

  it('compares a copied line with the month before', () => {
    expect(change([line('a', 3499, { previousBudget: 2999 })])).toBe(500);
    expect(change([line('a', 2000, { previousBudget: 2999 })])).toBe(-999);
    expect(change([line('a', 2999, { previousBudget: 2999 })])).toBe(0);
  });

  it('says nothing of a line that was not copied', () => {
    expect(change([line('a', 3499)])).toBe(0);
    expect(change([line('a', 3499, { previousBudget: null })])).toBe(0);
  });

  it('compares the sum of the sub-lines', () => {
    expect(
      change([
        line('a', 0, { previousBudget: 5000 }),
        line('b', 5000, { parentId: 'a', previousBudget: 5000 }),
        line('c', 700, { parentId: 'a' }),
      ]),
    ).toBe(700);
  });
});
