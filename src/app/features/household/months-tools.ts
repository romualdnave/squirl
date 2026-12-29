import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MonthsView } from '../../core/months-view';
import { OrderButton } from '../../ui/order-button';
import { SearchField } from '../../ui/search-field';

/** The search of "Tous les mois", then how many months show and their order. */
@Component({
  selector: 'sq-months-tools',
  imports: [TranslatePipe, SearchField, OrderButton],
  template: `
    <sq-search-field
      [label]="'months.search' | t"
      [placeholder]="'months.searchHint' | t"
      [(value)]="view.search"
    />
    @if (!noneFound()) {
      <div class="order">
        <span class="muted" role="status" data-testid="months-count">{{ count() }}</span>
        <sq-order-button [(oldestFirst)]="view.oldestFirst" />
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
export class MonthsTools {
  protected readonly view = inject(MonthsView);
  /** "28 mois", or "2 mois sur 28"; empty until the months are read. */
  readonly count = input('');
  /** Whether the search finds nothing: there is no order to choose. */
  readonly noneFound = input(false);
}
