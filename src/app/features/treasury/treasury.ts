import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { buildLines, expectedDelta } from '../../budget/budget';
import { dayMonth } from '../../ui/dates';
import { addMonths, monthKey, monthName, monthOnly } from '../../budget/month-key';
import { MonthSummary, Months } from '../../budget/months';
import {
  Direction,
  Move,
  Opening,
  TreasuryEntry,
  balancesAt,
  carryDate,
  forecastBalance,
  monthToForecast,
  oldestDate,
  treasuryHistory,
} from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { errorMessage } from '../../core/errors';
import { MessageKey } from '../../core/i18n/messages';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Sheet } from '../../ui/sheet';
import { EntryList } from './entry-list';
import { HistoryLink } from './history-link';
import { MoveForm } from './move-form';
import { TreasurySkeleton } from './treasury-skeleton';

/** How many entries show here; the others are in the history. */
const latestCount = 3;

type Panel =
  | { kind: 'new'; direction: Direction; prefill?: { label: string; amount: number } }
  | { kind: 'edit'; move: Move };

/** The shared treasury: its balance, recent balances and latest entries; withdrawals and deposits. */
@Component({
  selector: 'sq-treasury',
  imports: [
    TranslatePipe,
    MoneyPipe,
    Sheet,
    EntryList,
    HistoryLink,
    MoveForm,
    TreasurySkeleton,
    LoadError,
  ],
  template: `
    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (history(); as history) {
      <p class="balance appear" [class.bad]="balance() < 0" data-testid="treasury-balance">
        {{ balance() | money: 'eur' }}
      </p>
      <p class="muted">{{ 'treasury.subtitle' | t }}</p>

      <div class="bars appear" role="list" data-testid="treasury-bars">
        @for (bar of bars(); track bar.key) {
          <div
            class="bar-col"
            role="listitem"
            [attr.data-testid]="bar.forecast ? 'treasury-forecast' : null"
          >
            <span class="value" [class.bad]="bar.value < 0">{{ bar.value | money: 'round' }}</span>
            <i
              [class.now]="bar.now"
              [class.forecast]="bar.forecast"
              [class.neg]="bar.value < 0"
              [style.--share]="bar.share"
            ></i>
            <small>{{ bar.label }}</small>
          </div>
        }
      </div>
      @if (forecast(); as forecast) {
        <p class="legend" data-testid="treasury-forecast-note">
          <i [class.neg]="forecast.value < 0" aria-hidden="true"></i>
          {{
            'treasury.forecast' | t: { month: monthOnly(forecast.key), date: carryOn(forecast.key) }
          }}
        </p>
      }

      @if (offer(); as offer) {
        <section class="card catchup" data-testid="catchup-card">
          <h2>{{ 'catchup.title' | t }}</h2>
          <p class="muted">
            {{
              'catchup.body'
                | t: { amount: (balance() | money: 'eur'), month: monthOnly(offer.key) }
            }}
          </p>
          <button
            class="btn primary"
            type="button"
            [disabled]="busy()"
            (click)="catchUp(offer.key)"
          >
            {{ 'catchup.addToBudget' | t: { month: monthOnly(offer.next) } }}
          </button>
          <p class="small muted">
            {{
              'catchup.addHint'
                | t: { label: catchUpLabel(offer.key), amount: (-balance() | money: 'eur') }
            }}
          </p>
          <button
            class="btn secondary"
            type="button"
            [disabled]="busy()"
            (click)="deposit(offer.key)"
          >
            {{ 'catchup.deposit' | t: { amount: (-balance() | money: 'eur') } }}
          </button>
          <button class="btn link" type="button" [disabled]="busy()" (click)="dismiss()">
            {{ 'catchup.later' | t }}
          </button>
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
        </section>
      } @else if (pending(); as pending) {
        <p class="banner" data-testid="catchup-pending">
          {{
            'catchup.pending'
              | t: { amount: (pending.amount | money: 'eur'), month: monthOnly(pending.next) }
          }}
        </p>
      }

      <p class="eyebrow section-label">{{ 'treasury.latest' | t }}</p>
      <sq-entry-list
        [entries]="latest()"
        [lockedKeys]="lockedKeys()"
        [joined]="more()"
        (edit)="panel.set({ kind: 'edit', move: $event })"
      />
      @if (more()) {
        <sq-history-link [summary]="summary()" />
      }

      <div class="dock">
        <button
          class="btn primary"
          type="button"
          (click)="panel.set({ kind: 'new', direction: 'out' })"
        >
          + {{ 'treasury.addMove' | t }}
        </button>
      </div>

      @if (panel(); as panel) {
        <sq-sheet
          [heading]="(panel.kind === 'edit' ? 'treasury.editMove' : 'treasury.newMove') | t"
          (closed)="this.panel.set(null)"
        >
          <sq-move-form
            [householdId]="householdId()"
            [direction]="panel.kind === 'new' ? panel.direction : 'out'"
            [move]="panel.kind === 'edit' ? panel.move : null"
            [balance]="balance()"
            [lockedKeys]="lockedKeys()"
            [prefill]="panel.kind === 'new' ? (panel.prefill ?? null) : null"
            (changed)="changed()"
          />
        </sq-sheet>
      }
    } @else {
      <sq-treasury-skeleton />
    }
  `,
  styles: `
    :host {
      display: block;
      padding-bottom: 90px;
    }
    .balance {
      font: 800 40px var(--font-title);
      margin: 4px 0 0;
      font-variant-numeric: tabular-nums;
    }
    .balance.bad {
      color: var(--danger);
    }
    .catchup {
      padding: 14px 16px;
      margin: 16px 0;
      border-color: var(--danger-soft);
    }
    .catchup h2 {
      font-size: 17px;
      margin: 0 0 6px;
    }
    .catchup .btn {
      width: 100%;
      margin-top: 8px;
    }
    .catchup .small {
      font-size: 13px;
      margin: 6px 0 0;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      height: 150px;
      margin: 20px 0 8px;
    }
    .bar-col {
      flex: 1 1 0;
      min-width: 0;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      align-items: stretch;
      gap: 6px;
    }
    .bar-col i {
      display: block;
      flex: none;
      /* A share of what the amount and the month (18px and a 6px gap each) leave. */
      height: calc((100% - 48px) * var(--share));
      min-height: 4px;
      border-radius: 6px 6px 2px 2px;
      background: var(--pen-soft);
    }
    .bar-col i.now {
      background: var(--pen);
    }
    .bar-col i.neg {
      background: var(--danger-soft);
    }
    .bar-col i.forecast,
    .legend i {
      background: var(--paper);
      border: 2px dashed var(--pen);
    }
    .bar-col i.forecast.neg,
    .legend i.neg {
      background: var(--paper);
      border-color: var(--danger);
    }
    .legend {
      display: flex;
      gap: 10px;
      margin: 10px 0 0;
      color: var(--muted);
      font-size: 13px;
      line-height: 1.4;
    }
    .legend i {
      flex: none;
      width: 14px;
      height: 14px;
      margin-top: 2px;
      border-radius: 4px 4px 2px 2px;
    }
    .bar-col .value,
    .bar-col small {
      text-align: center;
      color: var(--muted);
      font-size: 12px;
      line-height: 18px;
      white-space: nowrap;
    }
    .bar-col .value {
      font-variant-numeric: tabular-nums;
    }
    .bar-col .value.bad {
      color: var(--danger);
    }
    .dock {
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 10;
      display: flex;
      gap: 10px;
      padding: 12px 20px calc(16px + env(safe-area-inset-bottom));
      background: linear-gradient(to top, var(--paper) 70%, transparent);
    }
    .dock .btn {
      margin: 0;
      max-width: 520px;
    }
    .dock {
      justify-content: center;
    }
  `,
})
export class Treasury implements OnInit {
  private readonly store = inject(TreasuryStore);
  private readonly months = inject(Months);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);
  private readonly shapes = inject(ScreenShapes);

  protected readonly balance = signal(0);
  protected readonly opening = signal<Opening>({ amount: 0, monthKey: null });
  protected readonly summaries = signal<MonthSummary[]>([]);
  protected readonly moves = signal<Move[]>([]);
  protected readonly loaded = signal(false);
  /** Why the treasury could not be loaded, when nothing shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly panel = signal<Panel | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  /** The latest closed month, and the catch-up decided for it. */
  protected readonly lastClosed = signal<{
    id: string;
    key: string;
    amount: number | null;
    dismissed: boolean;
  } | null>(null);
  /** Bringing a negative treasury back to 0, offered after a month closes. */
  protected readonly offer = computed(() => {
    const closed = this.lastClosed();
    return closed && this.balance() < 0 && closed.amount === null && !closed.dismissed
      ? { key: closed.key, next: addMonths(closed.key, 1) }
      : null;
  });
  /** A catch-up waiting for the next month to be prepared. */
  protected readonly pending = computed(() => {
    const closed = this.lastClosed();
    if (!closed || closed.amount === null) {
      return null;
    }
    const next = addMonths(closed.key, 1);
    return this.summaries().some((m) => m.key === next) ? null : { amount: closed.amount, next };
  });

  protected readonly householdId = computed(() => this.households.current()?.id ?? '');
  protected readonly lockedKeys = computed(() =>
    this.summaries()
      .filter((m) => m.locked)
      .map((m) => m.key),
  );
  protected readonly history = computed<TreasuryEntry[] | null>(() =>
    this.loaded() ? treasuryHistory(this.opening(), this.summaries(), this.moves()) : null,
  );
  protected readonly latest = computed(() => (this.history() ?? []).slice(0, latestCount));
  protected readonly more = computed(() => (this.history()?.length ?? 0) > latestCount);
  /** "18 opérations, depuis octobre 2025". */
  protected readonly summary = computed(() => {
    const all = this.history() ?? [];
    const oldest = oldestDate(all);
    return oldest
      ? this.i18n.t('treasury.allCount', {
          count: all.length,
          month: monthName(oldest.slice(0, 7), this.i18n.locale(), true),
        })
      : '';
  });
  /** What the month to forecast is expected to leave; null when there is none to show. */
  private readonly expected = signal<{ key: string; delta: number } | null>(null);
  /** The balance once `key` is carried over, shown for a few days before it is. */
  protected readonly forecast = computed(() => {
    const expected = this.expected();
    return expected
      ? {
          key: expected.key,
          value: forecastBalance(this.history() ?? [], expected.key, expected.delta),
        }
      : null;
  });
  /**
   * The balance at the end of each of the last five months, then the forecast.
   * The five end with the current month, or with the one still to carry over.
   */
  protected readonly bars = computed(() => {
    const forecast = this.forecast();
    const now = forecast?.key ?? monthKey(new Date());
    const keys = [-4, -3, -2, -1, 0].map((offset) => addMonths(now, offset));
    const values = balancesAt(this.history() ?? [], keys);
    if (forecast) {
      keys.push(addMonths(now, 1));
      values.push(forecast.value);
    }
    const top = Math.max(1, ...values.map(Math.abs));
    return keys.map((key, i) => {
      const [year, month] = key.split('-').map(Number);
      return {
        key,
        now: key === now,
        forecast: key > now,
        value: values[i],
        /** Its height, from 0 to 1: the furthest from zero fills the chart. */
        share: Math.abs(values[i]) / top,
        label: new Intl.DateTimeFormat(this.i18n.locale(), { month: 'short' }).format(
          new Date(year, month - 1, 1),
        ),
      };
    });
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
      await this.read(load);
    } catch (error) {
      if (load !== this.loads) {
        return;
      }
      // What was read earlier stays on screen.
      if (this.loaded()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  private async read(load: number): Promise<void> {
    const toForecast = monthToForecast(new Date());
    const [balance, opening, summaries, moves, month] = await Promise.all([
      this.store.balance(),
      this.store.opening(),
      this.months.summaries(),
      this.store.moves(),
      toForecast ? this.months.load(toForecast) : null,
    ]);
    if (load !== this.loads) {
      return;
    }
    const closed = summaries.find((m) => m.closed);
    const catchUp = closed ? await this.months.catchUp(closed.id) : null;
    if (load !== this.loads) {
      return;
    }
    this.lastClosed.set(closed && catchUp ? { id: closed.id, key: closed.key, ...catchUp } : null);
    this.balance.set(balance);
    this.opening.set(opening);
    this.summaries.set(summaries);
    this.moves.set(moves);
    // A closed month is in the balance already; one before the treasury starts never is.
    this.expected.set(
      month && !month.closed && (!opening.monthKey || month.key >= opening.monthKey)
        ? {
            key: month.key,
            delta: expectedDelta(buildLines(month.lines, month.payments), month.receipts),
          }
        : null,
    );
    this.loaded.set(true);
    this.shapes.set('treasury', {
      catchUp: !!this.offer(),
      pending: !!this.pending(),
      forecast: !!this.forecast(),
      entries: this.history()?.length ?? 0,
    });
  }

  protected monthOnly(key: string): string {
    return monthOnly(key, this.i18n.locale());
  }

  protected carryOn(key: string): string {
    return dayMonth(carryDate(key), this.i18n.locale(), true);
  }

  protected catchUpLabel(key: string): string {
    return this.i18n.t('catchup.label', { month: this.monthOnly(key) });
  }

  protected async catchUp(key: string): Promise<void> {
    await this.act((id) => this.months.catchUpTreasury(id, this.catchUpLabel(key)));
  }

  protected deposit(key: string): void {
    this.panel.set({
      kind: 'new',
      direction: 'in',
      prefill: { label: this.catchUpLabel(key), amount: -this.balance() },
    });
  }

  protected async dismiss(): Promise<void> {
    await this.act((id) => this.months.dismissCatchUp(id));
  }

  private async act(action: (monthId: string) => Promise<void>): Promise<void> {
    const closed = this.lastClosed();
    if (!closed) {
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await action(closed.id);
      await this.load();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changed(): Promise<void> {
    this.panel.set(null);
    await this.load();
  }
}
