export type SplitMode = 'prorata' | 'equal' | 'manual';

export const splitModes: SplitMode[] = ['prorata', 'equal', 'manual'];

/** A member as the split sees them, in the household's order. */
export interface SplitMember {
  userId: string;
  /** The month's income, in cents, or null when not entered. */
  income: number | null;
  /** The manual percentage (0 to 100, two decimals), or null. */
  manualShare: number | null;
}

export interface SplitPart {
  userId: string;
  /** Between 0 and 1. */
  coefficient: number;
  /** Cents. */
  share: number;
}

/** The parts of each member, or null when the split is incomplete. */
export type Split = SplitPart[] | null;

/**
 * Splits the month's budget between the members. Each share is rounded to the
 * cent and the last member gets the rest, so the shares add up to the budget.
 *
 * - prorata: income ÷ total income; incomplete if an income is missing or all are 0;
 * - equal: the same coefficient for everyone;
 * - manual: the first member with a percentage gets it, the other one the rest.
 */
export function split(budget: number, mode: SplitMode, members: SplitMember[]): Split {
  if (members.length === 0) {
    return null;
  }
  const coefficients = coefficientsOf(mode, members);
  if (!coefficients) {
    return null;
  }
  let given = 0;
  return members.map((member, i) => {
    const last = i === members.length - 1;
    const share = last ? budget - given : Math.round(budget * coefficients[i]);
    given += share;
    return { userId: member.userId, coefficient: coefficients[i], share };
  });
}

function coefficientsOf(mode: SplitMode, members: SplitMember[]): number[] | null {
  switch (mode) {
    case 'equal':
      return members.map(() => 1 / members.length);
    case 'prorata': {
      if (members.some((m) => m.income === null)) {
        return null;
      }
      const total = members.reduce((sum, m) => sum + (m.income ?? 0), 0);
      return total > 0 ? members.map((m) => (m.income ?? 0) / total) : null;
    }
    case 'manual': {
      const index = members.findIndex((m) => m.manualShare !== null);
      if (index < 0) {
        return null;
      }
      if (members.length === 1) {
        return [1];
      }
      const set = members[index].manualShare! / 100;
      // Two members at most: the other one gets the rest.
      return members.map((_, i) => (i === index ? set : 1 - set));
    }
  }
}
