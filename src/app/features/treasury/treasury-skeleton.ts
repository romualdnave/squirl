import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ScreenShapes, times } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';

/** The treasury while it loads: its balance, recent balances and history. */
@Component({
  selector: 'sq-treasury-skeleton',
  imports: [TranslatePipe, Skeleton],
  template: `
    <sq-skeleton>
      <div class="balance">
        <i class="sk" style="width: 196px; height: 34px; border-radius: 8px"></i>
      </div>
      <p class="muted">{{ 'treasury.subtitle' | t }}</p>
      <div class="bars">
        @for (height of heights; track $index) {
          <div class="bar-col">
            <span class="month"><i class="sk" style="width: 38px; height: 8px"></i></span>
            <i class="sk value" [style.height.px]="height"></i>
            <span class="month"><i class="sk" style="width: 24px; height: 8px"></i></span>
          </div>
        }
      </div>
      @if (shape.catchUp) {
        <div class="card catchup">
          <div class="line"><i class="sk" style="width: 190px; height: 15px"></i></div>
          <div class="line"><i class="sk" style="width: 100%; height: 12px"></i></div>
          <div class="line"><i class="sk" style="width: 60%; height: 12px"></i></div>
          <i class="sk" style="width: 100%; height: 50px; border-radius: 14px"></i>
          <i class="sk" style="width: 100%; height: 50px; border-radius: 14px"></i>
        </div>
      } @else if (shape.pending) {
        <div class="banner">
          <div class="line"><i class="sk" style="width: 90%; height: 12px"></i></div>
          <div class="line"><i class="sk" style="width: 50%; height: 12px"></i></div>
        </div>
      }
      <p class="eyebrow section-label">{{ 'treasury.history' | t }}</p>
      <div class="card rows">
        @for (i of entries; track i) {
          <div class="entry">
            <span>
              <span class="line"><i class="sk label" [style.width.px]="widths[i % 3]"></i></span>
              <span class="line note"><i class="sk" style="width: 112px; height: 9px"></i></span>
            </span>
            <i class="sk" style="width: 74px; height: 13px"></i>
          </div>
        }
      </div>
    </sq-skeleton>
  `,
  styles: `
    :host {
      display: block;
    }
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .balance {
      display: flex;
      align-items: center;
      height: 48px;
      margin-top: 4px;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      height: 150px;
      margin: 20px 0 8px;
    }
    .bar-col {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .value {
      border-radius: 6px 6px 2px 2px;
    }
    .month {
      display: flex;
      align-items: center;
      justify-content: center;
      height: 18px;
    }
    .catchup {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 14px 16px;
      margin: 16px 0;
    }
    .banner {
      margin: 16px 0;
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
    .label {
      height: 13px;
    }
    .note {
      height: 19.5px;
    }
  `,
})
export class TreasurySkeleton {
  protected readonly shape = inject(ScreenShapes).get('treasury');
  protected readonly entries = times(this.shape.entries);
  protected readonly heights = [44, 62, 52, 78, 70];
  protected readonly widths = [168, 124, 146];
}
