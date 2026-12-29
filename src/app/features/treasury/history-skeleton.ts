import { Component, inject } from '@angular/core';
import { ScreenShapes, fitting } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';
import { EntryRowsSkeleton } from './entry-rows-skeleton';

/** The treasury's history while it loads: its entries, by year. */
@Component({
  selector: 'sq-history-skeleton',
  imports: [Skeleton, EntryRowsSkeleton],
  template: `
    <sq-skeleton>
      @for (entries of years; track $index) {
        <div class="year"><i class="sk" style="width: 34px; height: 9px"></i></div>
        <sq-entry-rows-skeleton [count]="entries" />
      }
    </sq-skeleton>
  `,
  styles: `
    :host {
      display: block;
    }
    .year {
      display: flex;
      align-items: center;
      height: 16.5px;
      margin: 20px 4px 6px;
    }
  `,
})
export class HistorySkeleton {
  protected readonly years = fitting(inject(ScreenShapes).get('history').years);
}
