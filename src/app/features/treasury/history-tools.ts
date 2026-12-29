import { Component, input, model } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ScreenShapes } from '../../core/screen-shapes';
import { OrderButton } from '../../ui/order-button';
import { SearchField } from '../../ui/search-field';

/** From this many entries on, the history can be searched and reversed. */
export const manyEntries = 7;

/** Whether as many are expected before they are read: as last time. */
export function expectsManyEntries(shapes: ScreenShapes): boolean {
  return shapes.get('history').years.reduce((sum, n) => sum + n, 0) >= manyEntries;
}

/** The search of the treasury's history, then how many entries show and their order. */
@Component({
  selector: 'sq-history-tools',
  imports: [TranslatePipe, SearchField, OrderButton],
  template: `
    <sq-search-field
      [label]="'history.search' | t"
      [placeholder]="'history.searchHint' | t"
      [(value)]="search"
    />
    @if (!noneFound()) {
      <div class="order">
        <span class="muted" role="status" data-testid="history-count">{{ count() }}</span>
        <sq-order-button [(oldestFirst)]="oldestFirst" />
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-top: 16px;
    }
    /* The button's height leaves room enough before the first year. */
    .order {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin: 4px 0 -12px 4px;
      font-size: 14px;
    }
  `,
})
export class HistoryTools {
  readonly search = model('');
  readonly oldestFirst = model(false);
  /** "18 opérations", or "2 opérations sur 18"; empty until they are read. */
  readonly count = input('');
  /** Whether the search finds nothing: there is no order to choose. */
  readonly noneFound = input(false);
}
