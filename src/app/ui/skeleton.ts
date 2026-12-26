import { Component } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';

/**
 * Wraps the placeholders shown while a screen loads: they keep the frames and
 * fixed labels of the screen, with `.sk` blocks where the data will be.
 * Screen readers only hear that the screen is loading.
 */
@Component({
  selector: 'sq-skeleton',
  imports: [TranslatePipe],
  template: `
    <span class="said" role="status">{{ 'app.loading' | t }}</span>
    <div aria-hidden="true" data-testid="skeleton"><ng-content /></div>
  `,
  styles: `
    :host {
      display: block;
    }
    .said {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
})
export class Skeleton {}
