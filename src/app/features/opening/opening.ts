import { Component, computed, inject, input, output } from '@angular/core';
import { monthName } from '../../budget/month-key';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { MonthsView } from '../../core/months-view';
import { ScreenShapes } from '../../core/screen-shapes';
import { LoadError } from '../../ui/load-error';
import { CategoriesSkeleton } from '../categories/categories-skeleton';
import { AllMonthsSkeleton } from '../household/all-months-skeleton';
import { HomeSkeleton } from '../household/home-skeleton';
import { MonthsTools } from '../household/months-tools';
import { MonthSkeleton } from '../month/month-skeleton';
import { SplitSkeleton } from '../split/split-skeleton';
import { HistorySkeleton } from '../treasury/history-skeleton';
import { HistoryTools, expectsManyEntries } from '../treasury/history-tools';
import { TreasurySkeleton } from '../treasury/treasury-skeleton';
import { screenOf } from './screen-of';

/**
 * The app opening on a screen: while the session and the household are read,
 * and the screen fetched, its placeholders already show. Should that fail,
 * says so instead of leaving the page empty.
 */
@Component({
  selector: 'sq-opening',
  imports: [
    TranslatePipe,
    LoadError,
    HomeSkeleton,
    MonthSkeleton,
    SplitSkeleton,
    TreasurySkeleton,
    HistoryTools,
    HistorySkeleton,
    AllMonthsSkeleton,
    MonthsTools,
    CategoriesSkeleton,
  ],
  template: `
    @if (error(); as error) {
      <sq-load-error [error]="error" (retry)="retry.emit()" />
    } @else if (screen(); as screen) {
      @if (screen.name !== 'home') {
        <div class="topbar" aria-hidden="true">
          <span class="back">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M15 6l-6 6 6 6" />
            </svg>
            {{ back() }}
          </span>
        </div>
        <h1 aria-hidden="true">{{ title() }}</h1>
      }
      @switch (screen.name) {
        @case ('home') {
          <sq-home-skeleton [opening]="true" />
        }
        @case ('month') {
          <sq-month-skeleton [key]="key()" />
        }
        @case ('split') {
          <sq-split-skeleton />
        }
        @case ('treasury') {
          <sq-treasury-skeleton />
        }
        @case ('history') {
          @if (manyEntries) {
            <sq-history-tools inert />
          }
          <sq-history-skeleton />
        }
        @case ('months') {
          <p class="muted intro" aria-hidden="true">{{ 'months.intro' | t }}</p>
          @if (manyMonths) {
            <sq-months-tools inert />
          }
          <sq-all-months-skeleton />
        }
        @case ('categories') {
          <p class="muted" aria-hidden="true">{{ 'categories.blurb' | t }}</p>
          <p class="banner warn past" aria-hidden="true">{{ 'categories.pastNotice' | t }}</p>
          <sq-categories-skeleton />
        }
      }
    }
  `,
  styles: `
    .intro {
      margin: 0 4px;
      font-size: 14px;
    }
    .past {
      margin: 12px 0 16px;
      font-weight: 400;
    }
  `,
})
export class Opening {
  private readonly i18n = inject(I18n);

  /** The address the app opens on. */
  readonly url = input.required<string>();
  /** Why it could not open, if it failed. */
  readonly error = input<MessageKey | null>(null);
  readonly retry = output<void>();

  /** Whether "Tous les mois" is expected to open with its search. */
  protected readonly manyMonths = inject(MonthsView).expectsMany();

  /** Whether the treasury's history is expected to open with its search. */
  protected readonly manyEntries = expectsManyEntries(inject(ScreenShapes));

  protected readonly screen = computed(() => screenOf(this.url()));
  /** The month of a month's screens. */
  protected readonly key = computed(() => {
    const screen = this.screen();
    return screen && 'key' in screen ? screen.key : '';
  });
  private readonly month = computed(() => monthName(this.key(), this.i18n.locale()));

  protected readonly title = computed(() => {
    switch (this.screen()?.name) {
      case 'month':
        return this.month();
      case 'split':
        return this.i18n.t('split.title');
      case 'treasury':
        return this.i18n.t('treasury.title');
      case 'history':
        return this.i18n.t('treasury.history');
      case 'months':
        return this.i18n.t('months.title');
      case 'categories':
        return this.i18n.t('categories.title');
    }
    return '';
  });

  protected readonly back = computed(() => {
    switch (this.screen()?.name) {
      case 'split':
        return this.month();
      case 'history':
        return this.i18n.t('treasury.title');
      case 'categories':
        return this.i18n.t(
          /[?&]from=/.test(this.url()) ? 'categories.backToMonth' : 'settings.title',
        );
    }
    return this.i18n.t('month.back');
  });
}
