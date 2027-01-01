import { Component, computed, inject, input } from '@angular/core';
import { carryDate } from '../../budget/treasury';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ScreenShapes, fitting, times } from '../../core/screen-shapes';
import { today } from '../../budget/budget';
import { Skeleton } from '../../ui/skeleton';

/** A month while it loads: its totals, filters, and the lines by category. */
@Component({
  selector: 'sq-month-skeleton',
  imports: [TranslatePipe, Skeleton],
  template: `
    <sq-skeleton>
      @if (closed()) {
        <div class="banner warn"><i class="sk" style="width: 80%; height: 12px"></i></div>
      }
      <div class="card stats">
        <div class="figures">
          @for (figure of figures; track figure) {
            <div>
              <span class="eyebrow">{{ figure | t }}</span>
              <span class="figure"><i class="sk" style="width: 76px; height: 16px"></i></span>
            </div>
          }
        </div>
        <i class="sk progress"></i>
        @if (!ask) {
          <div class="entry"><i class="sk" style="width: 96px; height: 11px"></i></div>
        }
      </div>
      @if (ask) {
        <div class="ask"><i class="sk" style="width: 60%; height: 12px"></i></div>
      }

      <div class="filters">
        @for (filter of filters; track filter) {
          <span class="chip" [class.on]="$first"
            >{{ filter | t }} <i class="sk" style="width: 9px; height: 11px; border-radius: 4px"></i
          ></span>
        }
      </div>

      @for (lines of groups; track $index) {
        <div class="group">
          <i class="sk" style="width: 104px; height: 9px"></i
          ><i class="sk" style="width: 62px; height: 9px"></i>
        </div>
        <div class="card rows">
          @for (i of times(lines); track i) {
            <div class="row">
              <span class="column">
                <span class="line"><i class="sk" [style.width.px]="widths[i % 3]"></i></span>
                <span class="line meta"><i class="sk" style="width: 84px; height: 9px"></i></span>
              </span>
              <span class="column side">
                <span class="line"><i class="sk" style="width: 96px; height: 12px"></i></span>
                <i class="sk" style="width: 58px; height: 23.5px; border-radius: 99px"></i>
              </span>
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
    .progress {
      height: 8px;
      margin-top: 12px;
      border-radius: 8px;
    }
    .banner {
      display: flex;
      align-items: center;
      min-height: 72px;
    }
    .stats {
      padding: 14px 16px;
    }
    .stats:has(.entry) {
      padding-bottom: 0;
    }
    .entry {
      display: flex;
      align-items: center;
      height: 45px;
      margin-top: 12px;
      border-top: 1px solid var(--line-soft);
    }
    .ask {
      display: flex;
      align-items: center;
      height: 61px;
      margin-top: 10px;
      padding: 0 16px;
      border-radius: 14px;
      background: var(--warn-soft);
    }
    .figures {
      display: grid;
      grid-template-columns: repeat(3, auto);
      justify-content: space-between;
    }
    .figures > div {
      display: flex;
      flex-direction: column;
      padding-left: 12px;
      border-left: 1px solid var(--line);
    }
    .figures > div:first-child {
      padding-left: 0;
      border-left: 0;
    }
    .figure {
      display: flex;
      align-items: center;
      height: 28.5px;
    }
    .filters {
      display: flex;
      gap: 8px;
      justify-content: safe center;
      margin: 16px 0 4px;
      overflow: hidden;
    }
    .chip {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: none;
      border: 1px solid var(--line-strong);
      background: var(--card);
      border-radius: 99px;
      padding: 6px 14px;
      font: 600 14px var(--font-text);
    }
    .chip.on {
      background: var(--ink);
      border-color: var(--ink);
      color: var(--paper);
    }
    .chip.on .sk {
      background: var(--muted);
      animation: none;
    }
    .group {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 44px;
      margin: 8px 4px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      height: 75px;
      padding: 12px 14px;
    }
    .row + .row {
      border-top: 1px solid var(--line-soft);
    }
    .column {
      justify-content: center;
      display: flex;
      flex-direction: column;
    }
    .side {
      justify-content: flex-start;
      align-items: flex-end;
      gap: 4px;
    }
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .line .sk {
      height: 12px;
    }
    .meta {
      height: 19.5px;
    }
  `,
})
export class MonthSkeleton {
  /** "2026-12": a month that has closed starts with a banner. */
  readonly key = input.required<string>();

  protected readonly closed = computed(() => today() >= carryDate(this.key()));
  protected readonly figures = ['month.budget', 'month.paid', 'month.delta'] as const;
  protected readonly filters = ['month.filterAll', 'month.filterTodo', 'month.filterOver'] as const;
  private readonly shape = inject(ScreenShapes).get('month');
  protected readonly groups = fitting(this.shape.groups);
  /** A month that closed never asks for anything. */
  protected get ask(): boolean {
    return this.shape.ask && !this.closed();
  }
  protected readonly times = times;
  protected readonly widths = [128, 92, 150];
}
