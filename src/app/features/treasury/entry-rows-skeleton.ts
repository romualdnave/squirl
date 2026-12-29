import { Component, input } from '@angular/core';
import { times } from '../../core/screen-shapes';

/** Rows of the treasury while they load. */
@Component({
  selector: 'sq-entry-rows-skeleton',
  template: `
    <div class="card rows" [class.joined]="joined()">
      @for (i of times(count()); track i) {
        <div class="entry">
          <span>
            <span class="line"><i class="sk label" [style.width.px]="widths[i % 3]"></i></span>
            <span class="line note"><i class="sk" style="width: 112px; height: 9px"></i></span>
          </span>
          <i class="sk" style="width: 74px; height: 13px"></i>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .joined {
      border-bottom-color: var(--line-soft);
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
    }
    .entry {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
    }
    .entry + .entry {
      border-top: 1px solid var(--line-soft);
    }
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .label {
      height: 13px;
    }
    .note {
      height: 19.5px;
    }
  `,
})
export class EntryRowsSkeleton {
  readonly count = input.required<number>();
  readonly joined = input(false);
  protected readonly times = times;
  protected readonly widths = [168, 124, 146];
}
