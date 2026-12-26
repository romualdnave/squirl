import { Component, inject } from '@angular/core';
import { ScreenShapes, fitting, times } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';

/** "Tous les mois" while it loads: its rows, by year. */
@Component({
  selector: 'sq-all-months-skeleton',
  imports: [Skeleton],
  template: `
    <sq-skeleton>
      @for (months of years; track $index) {
        <div class="year"><i class="sk" style="width: 34px; height: 9px"></i></div>
        <div class="card rows">
          @for (i of times(months); track i) {
            <div class="month">
              <span>
                <span class="line"><i class="sk name" [style.width.px]="widths[i % 3]"></i></span>
                <span class="line note"><i class="sk" style="width: 176px; height: 10px"></i></span>
              </span>
              <svg
                class="chevron"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M9 6l6 6-6 6" />
              </svg>
            </div>
          }
        </div>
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
    .month {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
    }
    .month + .month {
      border-top: 1px solid var(--line-soft);
    }
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .name {
      height: 13px;
    }
    .note {
      height: 21px;
    }
    .chevron {
      flex: none;
    }
  `,
})
export class AllMonthsSkeleton {
  protected readonly years = fitting(inject(ScreenShapes).get('months').years);
  protected readonly times = times;
  protected readonly widths = [124, 138, 112];
}
