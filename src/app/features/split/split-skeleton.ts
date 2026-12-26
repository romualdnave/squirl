import { Component, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ScreenShapes, times } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';

/** The split of a month while it loads: its mode, and each member's card. */
@Component({
  selector: 'sq-split-skeleton',
  imports: [TranslatePipe, Skeleton],
  template: `
    <sq-skeleton>
      <div class="line budget"><i class="sk" style="width: 230px; height: 12px"></i></div>
      <div class="modes">
        @for (mode of modes; track mode) {
          <span>{{ mode | t }}</span>
        }
      </div>
      <i class="sk" style="width: 100%; height: 10px; border-radius: 10px"></i>
      <div class="legend">
        <i class="sk" style="width: 76px; height: 10px"></i
        ><i class="sk" style="width: 76px; height: 10px"></i>
      </div>
      @for (i of members; track i) {
        <div class="card member">
          <div class="who">
            <i class="sk" style="width: 36px; height: 36px; border-radius: 18px"></i>
            <span class="name">
              <span class="line"><i class="sk" style="width: 84px; height: 13px"></i></span>
              <span class="income"
                ><i class="sk" style="width: 56px; height: 10px"></i
                ><i class="sk" style="width: 120px; height: 48px; border-radius: 12px"></i
              ></span>
            </span>
            <span class="line coef"><i class="sk" style="width: 48px; height: 18px"></i></span>
          </div>
          <div class="to-pay">
            <span>{{ 'split.toPay' | t }}</span>
            <i class="sk" style="width: 86px; height: 13px"></i>
          </div>
          <div class="paid">
            <i class="sk" style="width: 72px; height: 23.5px; border-radius: 99px"></i
            ><i class="sk" style="width: 100%; height: 50px; border-radius: 14px"></i>
          </div>
        </div>
      }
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
    .budget {
      margin: 16px 0;
    }
    .modes {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      background: var(--line);
      border-radius: 14px;
      padding: 4px;
      margin: 16px 0;
      color: var(--muted);
      text-align: center;
    }
    .modes span {
      padding: 10px 0;
    }
    .legend {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 19.5px;
      margin: 6px 0 14px;
    }
    .member {
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .who {
      display: grid;
      grid-template-columns: 36px 1fr auto;
      gap: 12px;
      align-items: start;
    }
    .name {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .income {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .coef {
      height: 33px;
    }
    .to-pay {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1px dashed var(--line-strong);
      margin-top: 12px;
      padding-top: 10px;
    }
    .paid {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 10px;
    }
  `,
})
export class SplitSkeleton {
  protected readonly modes = ['split.prorata', 'split.equal', 'split.manual'] as const;
  protected readonly members = times(inject(ScreenShapes).get('split').members);
}
