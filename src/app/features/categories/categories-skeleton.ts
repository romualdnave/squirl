import { Component, inject } from '@angular/core';
import { ScreenShapes, times } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';

/** The household's categories while they load. */
@Component({
  selector: 'sq-categories-skeleton',
  imports: [Skeleton],
  template: `
    <sq-skeleton>
      <div class="card rows">
        @for (i of categories; track i) {
          <div class="category">
            <span>
              <span class="line"><i class="sk name" [style.width.px]="widths[i % 3]"></i></span>
              <span class="line note"><i class="sk" style="width: 58px; height: 10px"></i></span>
            </span>
            <i class="sk" style="width: 118px; height: 13px"></i>
          </div>
        }
      </div>
      <i class="sk add"></i>
    </sq-skeleton>
  `,
  styles: `
    :host {
      display: block;
    }
    .category {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 60px;
      padding: 6px 16px;
    }
    .category + .category {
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
      height: 20px;
    }
    .add {
      height: 50px;
      margin-top: 16px;
      border-radius: 14px;
    }
  `,
})
export class CategoriesSkeleton {
  protected readonly categories = times(inject(ScreenShapes).get('categories').count);
  protected readonly widths = [96, 132, 78];
}
