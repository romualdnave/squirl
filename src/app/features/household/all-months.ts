import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { monthKey, monthName } from '../../budget/month-key';
import { matchesMonth } from '../../budget/month-search';
import { MonthSummary, Months } from '../../budget/months';
import { byYear } from '../../budget/years';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { reloadOnChange } from '../../core/live';
import { MonthReturn } from '../../core/month-return';
import { MonthsView, manyMonths } from '../../core/months-view';
import { ScreenShapes } from '../../core/screen-shapes';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { AllMonthsSkeleton } from './all-months-skeleton';
import { MonthsTools } from './months-tools';

/** Every month of the household, grouped by year, latest first unless reversed. */
@Component({
  selector: 'sq-all-months',
  imports: [RouterLink, TranslatePipe, MoneyPipe, AllMonthsSkeleton, LoadError, MonthsTools],
  template: `
    <nav class="topbar">
      <a routerLink="/home" class="back">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 6l-6 6 6 6" />
        </svg>
        {{ 'month.back' | t }}
      </a>
    </nav>
    <h1>{{ 'months.title' | t }}</h1>
    <p class="muted intro">{{ 'months.intro' | t }}</p>

    @if (searchable()) {
      <sq-months-tools [count]="count()" [noneFound]="noneFound()" />
    }

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (years(); as years) {
      @if (years.length) {
        @for (group of years; track group.year) {
          <p class="eyebrow section-label appear">{{ group.year }}</p>
          <ul class="card rows months" [attr.data-year]="group.year">
            @for (month of group.months; track month.id) {
              <li>
                <a [routerLink]="['/month', month.key]" [attr.data-month]="month.key">
                  <span class="text appear">
                    <b>
                      {{ name(month.key) }}
                      @if (month.key === today) {
                        <span class="pill">{{ 'home.current' | t }}</span>
                      }
                      @if (month.locked) {
                        <svg
                          class="lock"
                          width="13"
                          height="13"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="2.2"
                          stroke-linecap="round"
                          aria-label="🔒"
                        >
                          <rect x="5" y="11" width="14" height="10" rx="2" />
                          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                        </svg>
                      }
                    </b>
                    @if (month.closed) {
                      <span [class]="month.delta < 0 ? 'bad' : 'good'">
                        @if (month.delta > 0) {
                          {{ 'home.under' | t: { amount: (month.delta | money: 'eur') } }}
                        } @else if (month.delta < 0) {
                          {{ 'home.overBudget' | t: { amount: (-month.delta | money: 'eur') } }}
                        } @else {
                          {{ 'home.onBudget' | t }}
                        }
                      </span>
                    } @else {
                      <span class="muted">
                        {{ month.paid | money: 'eur' }}
                        {{ 'home.paidOf' | t: { budget: (month.budget | money: 'eur') } }}
                      </span>
                    }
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
                    aria-hidden="true"
                  >
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </a>
              </li>
            }
          </ul>
        }
      } @else if (noneFound()) {
        <div class="none" role="status" data-testid="months-none">
          <p>
            <b>{{ 'months.none' | t: { search: view.search().trim() } }}</b>
          </p>
          <p class="muted">{{ range() }}</p>
          <button class="btn link" type="button" (click)="view.search.set('')">
            {{ 'search.clear' | t }}
          </button>
        </div>
      } @else {
        <p class="muted">{{ 'home.noMonth' | t }}</p>
      }
    } @else {
      <sq-all-months-skeleton />
    }
  `,
  styles: `
    .intro {
      margin: 0 4px;
      font-size: 14px;
    }
    .none {
      margin-top: 40px;
      text-align: center;
      overflow-wrap: anywhere;
    }
    .none p {
      margin: 0 0 4px;
    }
    .none .muted {
      font-size: 14px;
    }
    .months a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      color: inherit;
      text-decoration: none;
    }
    .text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .text b {
      display: inline-flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px 8px;
    }
    .text > span {
      font-size: 14px;
    }
    .pill {
      border-radius: 99px;
      padding: 0 8px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.08em;
      line-height: 20px;
      text-transform: uppercase;
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .lock {
      color: var(--muted);
    }
    .chevron {
      flex: none;
    }
    .good {
      color: var(--pen-dark);
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class AllMonths implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);
  private readonly shapes = inject(ScreenShapes);

  protected readonly today = monthKey(new Date());
  private readonly summaries = signal<MonthSummary[] | null>(null);
  protected readonly view = inject(MonthsView);
  private readonly expected = this.view.expectsMany();
  protected readonly searchable = computed(() => {
    const all = this.summaries();
    return !this.failed() && (all ? all.length >= manyMonths : this.expected);
  });
  /** The months that answer the search, in the order chosen. */
  private readonly found = computed(() => {
    const all = this.summaries();
    if (!all || !this.searchable()) {
      return all;
    }
    const found = all.filter((m) => matchesMonth(this.name(m.key), this.view.search()));
    return this.view.oldestFirst() ? found.reverse() : found;
  });
  protected readonly years = computed(() => {
    const found = this.found();
    return found ? byYear(found) : null;
  });
  protected readonly noneFound = computed(
    () => !!this.summaries()?.length && this.found()?.length === 0,
  );
  /** "28 mois", or "2 mois sur 28" during a search. */
  protected readonly count = computed(() => {
    const total = this.summaries()?.length;
    if (!total) {
      return '';
    }
    return this.view.search().trim()
      ? this.i18n.t('months.found', { count: this.found()?.length ?? 0, total })
      : this.i18n.t('months.count', { count: total });
  });
  /** The first and last months, when a search finds none. */
  protected readonly range = computed(() => {
    const all = this.summaries() ?? [];
    return all.length
      ? this.i18n.t('months.range', {
          from: monthName(all.at(-1)!.key, this.i18n.locale(), true),
          to: monthName(all[0].key, this.i18n.locale(), true),
        })
      : '';
  });

  /** Why the months could not be loaded, when none shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);

  constructor() {
    // Kept on the way back from a month, not on a new visit from the home.
    if (!inject(MonthReturn).fromList()) {
      this.view.reset();
    }
    reloadOnChange(() => this.load());
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  /** Counts loads: only the latest one shows its result. */
  private loads = 0;

  protected async load(): Promise<void> {
    const load = ++this.loads;
    this.failed.set(null);
    try {
      const summaries = await this.months.summaries();
      if (load === this.loads) {
        this.summaries.set(summaries);
        this.shapes.set('months', { years: byYear(summaries).map((y) => y.months.length) });
      }
    } catch (error) {
      if (load !== this.loads) {
        return;
      }
      // What was read earlier stays on screen.
      if (this.summaries()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  protected name(key: string): string {
    return monthName(key, this.i18n.locale());
  }
}
