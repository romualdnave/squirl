import { Component, ViewEncapsulation, computed, inject } from '@angular/core';
import { I18n } from '../core/i18n/i18n';

/**
 * Shows "€" inside an amount field, where the language writes it: after the
 * amount in French, before it in English. The sign is not part of the value.
 *
 *     <sq-euro-field><input class="amount" inputmode="decimal" /></sq-euro-field>
 */
@Component({
  selector: 'sq-euro-field',
  template: `<ng-content /><span class="euro" aria-hidden="true">€</span>`,
  host: { '[class.before]': 'before()' },
  // The styles reach the projected input.
  encapsulation: ViewEncapsulation.None,
  styles: `
    sq-euro-field {
      position: relative;
      display: block;
    }
    sq-euro-field > input {
      padding-right: 32px;
    }
    sq-euro-field > .euro {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 14px;
      display: grid;
      place-items: center;
      color: var(--muted);
      pointer-events: none;
    }
    sq-euro-field.before > input {
      padding-right: 14px;
      padding-left: 32px;
    }
    sq-euro-field.before > .euro {
      right: auto;
      left: 14px;
    }
  `,
})
export class EuroField {
  private readonly i18n = inject(I18n);
  protected readonly before = computed(() => !this.i18n.locale().startsWith('fr'));
}
