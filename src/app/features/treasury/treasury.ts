import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addMonths, monthKey, monthName, monthOnly } from '../../budget/month-key';
import { MonthSummary, Months } from '../../budget/months';
import {
  Direction,
  Move,
  Opening,
  TreasuryEntry,
  balancesAt,
  treasuryHistory,
} from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { errorMessage } from '../../core/errors';
import { MessageKey } from '../../core/i18n/messages';
import { dayMonth } from '../../ui/dates';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Sheet } from '../../ui/sheet';
import { MoveForm } from './move-form';
import { TreasurySkeleton } from './treasury-skeleton';

type Panel =
  | { kind: 'new'; direction: Direction; prefill?: { label: string; amount: number } }
  | { kind: 'edit'; move: Move };

/** The shared treasury: its balance, recent balances and history; withdrawals and deposits. */
@Component({
  selector: 'sq-treasury',
  imports: [RouterLink, TranslatePipe, MoneyPipe, Sheet, MoveForm, TreasurySkeleton, LoadError],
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
    <h1>{{ 'treasury.title' | t }}</h1>

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (history(); as history) {
      <p class="balance appear" [class.bad]="balance() < 0" data-testid="treasury-balance">
        {{ balance() | money: 'eur' }}
      </p>
      <p class="muted">{{ 'treasury.subtitle' | t }}</p>

      <div class="bars appear" role="list" data-testid="treasury-bars">
        @for (bar of bars(); track bar.key; let last = $last) {
          <div class="bar-col" role="listitem">
            <span class="value" [class.bad]="bar.value < 0">{{ bar.value | money: 'round' }}</span>
            <i [class.now]="last" [class.neg]="bar.value < 0" [style.--share]="bar.share"></i>
            <small>{{ bar.label }}</small>
          </div>
        }
      </div>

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

      <p class="eyebrow section-label">{{ 'treasury.history' | t }}</p>
      <ul class="card rows appear" data-testid="treasury-history">
        @for (entry of history; track $index) {
          <li>
            @switch (entry.kind) {
              @case ('carry') {
                <a class="entry" [routerLink]="['/month', entry.monthKey]">
                  <span class="what">
                    {{
                      (entry.amount < 0 ? 'treasury.overrun' : 'treasury.surplus')
                        | t: { month: monthOf(entry.monthKey) }
                    }}
                    <small>{{ 'treasury.carry' | t }} · {{ date(entry.date) }}</small>
                  </span>
                  <b [class.good]="entry.amount > 0" [class.bad]="entry.amount < 0">{{
                    entry.amount | money: 'signed'
                  }}</b>
                </a>
              }
              @case ('move') {
                <button
                  type="button"
                  class="entry"
                  [disabled]="isLocked(entry.move)"
                  (click)="panel.set({ kind: 'edit', move: entry.move })"
                >
                  <span class="what">
                    {{ entry.move.label }}
                    <small>
                      {{
                        (entry.move.direction === 'out'
                          ? 'treasury.withdrawal'
                          : 'treasury.deposit'
                        ) | t
                      }}
                      · {{ date(entry.date) }}
                      @if (nameOf(entry.move.createdBy); as name) {
                        · {{ name }}
                      }
                    </small>
                  </span>
                  <b [class.good]="entry.amount > 0" [class.bad]="entry.amount < 0">{{
                    entry.amount | money: 'signed'
                  }}</b>
                </button>
              }
              @case ('opening') {
                <div class="entry">
                  <span class="what">
                    {{ 'treasury.opening' | t }}
                    @if (entry.date) {
                      <small>{{ date(entry.date) }}</small>
                    }
                  </span>
                  <b>{{ entry.amount | money }}</b>
                </div>
              }
            }
          </li>
        }
      </ul>

      <div class="dock">
        <button
          class="btn secondary"
          type="button"
          (click)="panel.set({ kind: 'new', direction: 'in' })"
        >
          {{ 'treasury.deposit' | t }}
        </button>
        <button
          class="btn primary"
          type="button"
          (click)="panel.set({ kind: 'new', direction: 'out' })"
        >
          {{ 'treasury.withdrawal' | t }}
        </button>
      </div>

      @if (panel(); as panel) {
        <sq-sheet [heading]="heading(panel) | t" (closed)="this.panel.set(null)">
          <sq-move-form
            [householdId]="householdId()"
            [direction]="panel.kind === 'new' ? panel.direction : panel.move.direction"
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
      gap: 10px;
      height: 150px;
      margin: 20px 0 8px;
    }
    .bar-col {
      flex: 1;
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
    .entry {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    div.entry,
    button.entry:disabled {
      cursor: default;
    }
    .what small {
      display: block;
      color: var(--muted);
      font-size: 13px;
    }
    .entry b {
      font-variant-numeric: tabular-nums;
    }
    .good {
      color: var(--pen-dark);
    }
    .bad {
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
      flex: 1;
      margin: 0;
      max-width: 260px;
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
  /** The balance at the end of each of the last five months, the current one last. */
  protected readonly bars = computed(() => {
    const now = monthKey(new Date());
    const keys = [-4, -3, -2, -1, 0].map((offset) => addMonths(now, offset));
    const values = balancesAt(this.history() ?? [], keys);
    const top = Math.max(1, ...values.map(Math.abs));
    return keys.map((key, i) => {
      const [year, month] = key.split('-').map(Number);
      return {
        key,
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
    const [balance, opening, summaries, moves] = await Promise.all([
      this.store.balance(),
      this.store.opening(),
      this.months.summaries(),
      this.store.moves(),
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
    this.loaded.set(true);
    this.shapes.set('treasury', {
      catchUp: !!this.offer(),
      pending: !!this.pending(),
      entries: this.history()?.length ?? 0,
    });
  }

  protected monthOnly(key: string): string {
    return monthOnly(key, this.i18n.locale());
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

  protected heading(panel: Panel) {
    if (panel.kind === 'edit') {
      return panel.move.direction === 'out' ? 'treasury.editWithdrawal' : 'treasury.editDeposit';
    }
    return panel.direction === 'out' ? 'treasury.withdrawal' : 'treasury.deposit';
  }

  protected async changed(): Promise<void> {
    this.panel.set(null);
    await this.load();
  }

  protected monthOf(key: string): string {
    return monthName(key, this.i18n.locale(), true).replace(/\s\d{4}$/, (year) =>
      key.slice(0, 4) === monthKey(new Date()).slice(0, 4) ? '' : year,
    );
  }

  protected date(date: string): string {
    return dayMonth(date, this.i18n.locale());
  }

  protected isLocked(move: Move): boolean {
    return this.lockedKeys().includes(move.occurredOn.slice(0, 7));
  }

  protected nameOf(userId: string | null): string | null {
    return this.households.current()?.members.find((m) => m.userId === userId)?.displayName ?? null;
  }
}
