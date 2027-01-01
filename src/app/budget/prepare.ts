import { Category, Line, LineView, buildLines, groupByCategory } from './budget';

/** A budget to check while preparing a month: a line of the month before, or one of its sub-lines. */
export interface Carried {
  line: Line;
  /** The line this one is a sub-line of. */
  parent: Line | null;
}

/** A line with a comment. Its budget is `editable` unless its sub-lines hold it. */
export interface Commented extends Carried {
  editable: boolean;
}

/** A one-off line of the month before, that can be taken back for this month. */
export interface OneOff {
  line: Line;
  /** What it had in all, in cents. */
  budget: number;
  /** The line itself, or its sub-lines. */
  items: Carried[];
}

/** The lines of the month before, as the preparation of the next one shows them. */
export interface PreparePlan {
  /** Lines copied that carry a comment, first. */
  commented: Commented[];
  /** The other lines copied, by category. */
  groups: { category: Category | null; items: Carried[] }[];
  /** The lines not copied. */
  oneOffs: OneOff[];
}

/** Where a line's budget is entered: on itself, or on each of its sub-lines. */
function budgetsOf(view: LineView): Carried[] {
  return view.children.length
    ? view.children.map((child) => ({ line: child.line, parent: view.line }))
    : [{ line: view.line, parent: null }];
}

/** Sorts out the lines of a month for the preparation of the next one. */
export function preparePlan(lines: Line[], categories: Category[]): PreparePlan {
  const groups = groupByCategory(buildLines(lines, []), categories);
  const views = groups.flatMap((group) => group.lines);
  const copied = (view: LineView) => view.line.recurring;
  return {
    commented: views.filter(copied).flatMap((view) => {
      const items: Commented[] = budgetsOf(view).map((item) => ({ ...item, editable: true }));
      return (
        view.children.length
          ? [{ line: view.line, parent: null, editable: false }, ...items]
          : items
      ).filter((item) => item.line.comment);
    }),
    groups: groups
      .map((group) => ({
        category: group.category,
        items: group.lines
          .filter(copied)
          .flatMap(budgetsOf)
          .filter((item) => !item.line.comment),
      }))
      .filter((group) => group.items.length > 0),
    // A catch-up line makes up for one month only: Squirl adds it itself.
    oneOffs: views
      .filter((view) => !copied(view) && view.line.kind !== 'catchup')
      .map((view) => ({ line: view.line, budget: view.budget, items: budgetsOf(view) })),
  };
}

/**
 * How much a line copied from the month before now differs from it, in cents:
 * 0 when it does not, or when the line was not copied.
 */
export function budgetChange(view: LineView): number {
  const previous = view.line.previousBudget;
  return previous === null || previous === undefined ? 0 : view.budget - previous;
}
