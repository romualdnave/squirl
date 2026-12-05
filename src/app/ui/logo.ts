import { Component, computed, input } from '@angular/core';

/**
 * The acorn mark, drawn with the current text colour. The viewBox is cropped
 * to the stroke's ink (24-unit icon grid, stroke 2), so `size` is the height
 * of the ink and the box's left edge is the stroke's: it lines up with the
 * page margin and with the top and foot of the wordmark (see .wordmark).
 */
@Component({
  selector: 'sq-logo',
  template: `
    <svg
      [attr.width]="width()"
      [attr.height]="size()"
      viewBox="3.5 1.5 17 21"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.5v2.5" />
      <path d="M4.5 10.5c0-3.3 3.4-5.5 7.5-5.5s7.5 2.2 7.5 5.5Z" />
      <path d="M6 10.5c.3 5.6 2.8 9.6 6 11 3.2-1.4 5.7-5.4 6-11" />
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
  `,
})
export class Logo {
  readonly size = input(22);
  protected readonly width = computed(() => Math.round(((this.size() * 17) / 21) * 100) / 100);
}
