import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { monthName } from '../../budget/month-key';
import { matchesMonth } from '../../budget/month-search';
import { Months } from '../../budget/months';
import { Move, TreasuryEntry, balanceOf, oldestDate, treasuryHistory } from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { byYear } from '../../budget/years';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { LoadError } from '../../ui/load-error';
import { Sheet } from '../../ui/sheet';
import { EntryList } from './entry-list';
import { EntryTexts } from './entry-texts';
import { HistorySkeleton } from './history-skeleton';
import { HistoryTools, expectsManyEntries, manyEntries } from './history-tools';
import { MoveForm } from './move-form';

/** Every entry of the treasury, grouped by year, latest first unless reversed. */
@Component({
  selector: 'sq-treasury-history',
  imports: [
    RouterLink,
    TranslatePipe,
    LoadError,
    Sheet,
    EntryList,
    HistorySkeleton,
    HistoryTools,
    MoveForm,
  ],
  template: `
    <nav class="topbar">
      <a routerLink="/treasury" class="back">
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
        {{ 'treasury.title' | t }}
      </a>
    </nav>
    <h1>{{ 'treasury.history' | t }}</h1>

    @if (searchable()) {
      <sq-history-tools
        [(search)]="search"
        [(oldestFirst)]="oldestFirst"
        [count]="count()"
        [noneFound]="noneFound()"
      />
    }

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (years(); as years) {
      @for (group of years; track group.year) {
        <p class="eyebrow section-label appear">{{ group.year }}</p>
        <sq-entry-list
          [entries]="group.entries"
          [lockedKeys]="lockedKeys()"
          (edit)="editing.set($event)"
        />
      } @empty {
        <div class="none" role="status" data-testid="history-none">
          <p>
            <b>{{ 'history.none' | t: { search: search().trim() } }}</b>
          </p>
          <p class="muted">{{ range() }}</p>
          <button class="btn link" type="button" (click)="search.set('')">
            {{ 'search.clear' | t }}
          </button>
        </div>
      }

      @if (editing(); as move) {
        <sq-sheet [heading]="'treasury.editMove' | t" (closed)="editing.set(null)">
          <sq-move-form
            [householdId]="householdId()"
            [move]="move"
            [balance]="balance()"
            [lockedKeys]="lockedKeys()"
            (changed)="changed()"
          />
        </sq-sheet>
      }
    } @else {
      <sq-history-skeleton />
    }
  `,
  styles: `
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
  `,
})
export class TreasuryHistory implements OnInit {
  private readonly store = inject(TreasuryStore);
  private readonly months = inject(Months);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);
  private readonly shapes = inject(ScreenShapes);
  private readonly texts = inject(EntryTexts);

  protected readonly search = signal('');
  protected readonly oldestFirst = signal(false);
  protected readonly editing = signal<Move | null>(null);
  /** Why the history could not be loaded, when nothing shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly lockedKeys = signal<string[]>([]);
  private readonly history = signal<TreasuryEntry[] | null>(null);

  protected readonly householdId = computed(() => this.households.current()?.id ?? '');
  protected readonly balance = computed(() => balanceOf(this.history() ?? []));

  /** Before the entries are read, as many are expected as last time. */
  private readonly expected = expectsManyEntries(this.shapes);
  protected readonly searchable = computed(() => {
    const all = this.history();
    return !this.failed() && (all ? all.length >= manyEntries : this.expected);
  });
  /** The entries that answer the search, in the order chosen. */
  private readonly found = computed(() => {
    const all = this.history();
    if (!all || !this.searchable()) {
      return all;
    }
    const found = all.filter((e) => matchesMonth(this.texts.searched(e), this.search()));
    return this.oldestFirst() ? found.reverse() : found;
  });
  protected readonly years = computed(() => {
    const found = this.found();
    return found ? this.grouped(found) : null;
  });
  protected readonly noneFound = computed(() => this.found()?.length === 0);
  /** "18 opérations", or "2 opérations sur 18" during a search. */
  protected readonly count = computed(() => {
    const total = this.history()?.length;
    if (!total) {
      return '';
    }
    if (!this.search().trim()) {
      return this.i18n.t('history.count', { count: total });
    }
    const count = this.found()?.length ?? 0;
    return this.i18n.t(count === 1 ? 'history.foundOne' : 'history.found', { count, total });
  });
  /** The first and last months, when a search finds nothing. */
  protected readonly range = computed(() => {
    const all = this.history() ?? [];
    const from = oldestDate(all);
    const to = all[0]?.date;
    return from && to
      ? this.i18n.t('history.range', { from: this.monthOf(from), to: this.monthOf(to) })
      : '';
  });

  constructor() {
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
      const [opening, summaries, moves] = await Promise.all([
        this.store.opening(),
        this.months.summaries(),
        this.store.moves(),
      ]);
      if (load !== this.loads) {
        return;
      }
      const history = treasuryHistory(opening, summaries, moves);
      this.lockedKeys.set(summaries.filter((m) => m.locked).map((m) => m.key));
      this.history.set(history);
      this.shapes.set('history', { years: this.grouped(history).map((y) => y.entries.length) });
    } catch (error) {
      if (load !== this.loads) {
        return;
      }
      // What was read earlier stays on screen.
      if (this.history()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  /** By year; an opening balance without a date goes with the oldest entry. */
  private grouped(entries: TreasuryEntry[]) {
    const oldest = oldestDate(this.history() ?? entries) ?? '';
    const years = byYear(entries.map((entry) => ({ key: entry.date ?? oldest, entry })));
    return years.map((y) => ({ year: y.year, entries: y.months.map((m) => m.entry) }));
  }

  private monthOf(date: string): string {
    return monthName(date.slice(0, 7), this.i18n.locale(), true);
  }

  protected async changed(): Promise<void> {
    this.editing.set(null);
    await this.load();
  }
}
