import { Injectable, inject, signal } from '@angular/core';
import { ScreenShapes } from './screen-shapes';

/** From this many months on, the list can be searched and reversed. */
export const manyMonths = 7;

/**
 * The search and the order of "Tous les mois", kept while its months are
 * visited. The list starts afresh when opened from the household home.
 */
@Injectable({ providedIn: 'root' })
export class MonthsView {
  private readonly shapes = inject(ScreenShapes);

  readonly search = signal('');
  readonly oldestFirst = signal(false);

  /** Whether many months are expected before they are read: as last time. */
  expectsMany(): boolean {
    return this.shapes.get('months').years.reduce((sum, n) => sum + n, 0) >= manyMonths;
  }

  reset(): void {
    this.search.set('');
    this.oldestFirst.set(false);
  }
}
