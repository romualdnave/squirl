import { Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/i18n';
import { ScreenShapes, times } from '../../core/screen-shapes';
import { Skeleton } from '../../ui/skeleton';
import { PushCardSkeleton } from './push-card-skeleton';

/** The household home while it loads, with the cards it had last time. */
@Component({
  selector: 'sq-home-skeleton',
  imports: [TranslatePipe, Skeleton, PushCardSkeleton],
  template: `
    <sq-skeleton>
      @if (opening()) {
        <div class="title">
          <i class="sk" style="width: 204px; height: 26px; border-radius: 8px"></i
          ><svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
        </div>
        @if (shape.reminder) {
          <div class="card reminder">
            <i class="sk" style="width: 32px; height: 32px; border-radius: 16px"></i>
            <span class="text">
              <span class="line name"><i class="sk" style="width: 190px; height: 13px"></i></span>
              <span class="line note"><i class="sk" style="width: 230px; height: 11px"></i></span>
              <span class="line note"><i class="sk" style="width: 120px; height: 11px"></i></span>
            </span>
          </div>
        }
        @if (shape.push) {
          <sq-push-card-skeleton />
        }
      }

      @if (shape.month) {
        <div class="card current">
          <div class="line top">
            <i class="sk" style="width: 132px; height: 16px"></i
            ><i class="sk" style="width: 56px; height: 10px"></i>
          </div>
          <div class="line big">
            <i class="sk" style="width: 168px; height: 28px; border-radius: 8px"></i>
          </div>
          <div class="line"><i class="sk" style="width: 148px; height: 12px"></i></div>
          <i class="sk progress"></i>
          @if (shape.pills) {
            <div class="pills">
              @for (i of pills; track i) {
                <i class="sk pill" [style.width.px]="pillWidths[i]"></i>
              }
            </div>
          }
        </div>
        @if (shape.next) {
          <div class="card link-row">
            <i class="sk" style="width: 22px; height: 22px"></i>
            <span class="text">
              <span class="line name"><i class="sk" style="width: 104px; height: 13px"></i></span>
              <span class="line note"><i class="sk" style="width: 212px; height: 11px"></i></span>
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
        <div class="card link-row last">
          <svg
            class="calendar"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
          <span class="text">
            <b>{{ 'months.title' | t }}</b>
            <span class="line note"><i class="sk" style="width: 188px; height: 11px"></i></span>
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
      @if (shape.prepare) {
        <i class="sk prepare"></i>
      }

      <div class="card treasury">
        <span class="eyebrow">{{ 'treasury.card' | t }}</span>
        <div class="line big">
          <i class="sk" style="width: 156px; height: 28px; border-radius: 8px"></i>
        </div>
        @if (shape.lastCarry) {
          <div class="line small"><i class="sk" style="width: 262px; height: 11px"></i></div>
        }
        @if (shape.nextCarry) {
          <div class="line small"><i class="sk" style="width: 276px; height: 11px"></i></div>
        }
      </div>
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
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      height: 44px;
      margin-top: 24px;
      color: var(--faint);
    }
    .reminder {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 16px 0;
      padding: 12px 16px;
    }
    .text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      line-height: 1.35;
    }
    .name {
      height: 21.6px;
    }
    .note {
      height: 18.9px;
    }
    .current {
      padding: 16px;
      margin-top: 16px;
      border-bottom-color: var(--line-soft);
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
    }
    .top {
      justify-content: space-between;
      height: 21px;
    }
    .big {
      height: 38px;
      margin-top: 10px;
    }
    .pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 12px;
    }
    .pill {
      height: 23.5px;
      border-radius: 99px;
    }
    .link-row {
      display: flex;
      align-items: center;
      gap: 14px;
      min-height: 64px;
      margin: 0;
      padding: 12px 16px;
      border-top: 0;
      border-bottom-color: var(--line-soft);
      border-radius: 0;
    }
    .link-row.last {
      margin-bottom: 16px;
      border-bottom-color: var(--line);
      border-bottom-left-radius: var(--radius);
      border-bottom-right-radius: var(--radius);
    }
    .calendar {
      flex: none;
      color: var(--pen);
    }
    .chevron {
      flex: none;
      color: var(--muted);
    }
    .prepare {
      width: 100%;
      height: 50px;
      margin-top: 16px;
      border-radius: 14px;
    }
    .treasury {
      padding: 16px;
      margin: 16px 0;
    }
    .treasury .big {
      margin-top: 4px;
    }
    .treasury .small {
      height: 21px;
      margin-top: 6px;
    }
  `,
})
export class HomeSkeleton {
  /** The app is opening: the household itself is not known yet. */
  readonly opening = input(false);

  protected readonly shape = inject(ScreenShapes).get('home');
  protected readonly pillWidths = [162, 78, 134];
  protected readonly pills = times(Math.min(this.shape.pills, this.pillWidths.length));
}
