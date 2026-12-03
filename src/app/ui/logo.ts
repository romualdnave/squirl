import { Component, input } from '@angular/core';

/** The acorn mark, drawn with the current text colour. */
@Component({
  selector: 'sq-logo',
  template: `
    <svg
      [attr.width]="size() * 0.82"
      [attr.height]="size()"
      viewBox="3 1 18 22"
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
    }
  `,
})
export class Logo {
  readonly size = input(23);
}
