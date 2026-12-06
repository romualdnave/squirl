/** Months of one year, in the order they were given. */
export interface YearGroup<T> {
  year: string;
  months: T[];
}

/**
 * Groups months by year, keeping their order: months given latest first give
 * the latest year first.
 */
export function byYear<T extends { key: string }>(months: readonly T[]): YearGroup<T>[] {
  const groups: YearGroup<T>[] = [];
  for (const month of months) {
    const year = month.key.slice(0, 4);
    const last = groups.at(-1);
    if (last?.year === year) {
      last.months.push(month);
    } else {
      groups.push({ year, months: [month] });
    }
  }
  return groups;
}
