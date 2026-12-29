import { Component, model } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';

/** Says in which order a dated list shows, and reverses it. */
@Component({
  selector: 'sq-order-button',
  imports: [TranslatePipe],
  template: `
    <button
      type="button"
      [attr.aria-label]="(label() | t) + '. ' + ('order.reverse' | t)"
      (click)="oldestFirst.set(!oldestFirst())"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path [attr.d]="oldestFirst() ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'" />
      </svg>
      {{ label() | t }}
    </button>
  `,
  styles: `
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 44px;
      padding: 0 4px;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 14px var(--font-text);
      cursor: pointer;
    }
  `,
})
export class OrderButton {
  readonly oldestFirst = model(false);

  protected label() {
    return this.oldestFirst() ? 'order.oldest' : 'order.latest';
  }
}
