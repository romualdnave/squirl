import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addMonths, monthKey, monthName } from '../../budget/month-key';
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
import { dayMonth } from '../../ui/dates';
import { MoneyPipe } from '../../ui/money.pipe';
import { Sheet } from '../../ui/sheet';
import { MoveForm } from './move-form';

type Panel = { kind: 'new'; direction: Direction } | { kind: 'edit'; move: Move };

/** The shared treasury: its balance, recent balances and history; withdrawals and deposits. */
@Component({
  selector: 'sq-treasury',
  imports: [RouterLink, TranslatePipe, MoneyPipe, Sheet, MoveForm],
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

    @if (history(); as history) {
      <p class="balance" [class.bad]="balance() < 0" data-testid="treasury-balance">
        {{ balance() | money: 'eur' }}
      </p>
      <p class="muted">{{ 'treasury.subtitle' | t }}</p>

      <div class="bars" aria-hidden="true">
        @for (bar of bars(); track bar.key; let last = $last) {
          <div class="bar-col">
            <i [class.now]="last" [class.neg]="bar.value < 0" [style.height.%]="bar.height"></i>
            <small>{{ bar.label }}</small>
          </div>
        }
      </div>

      <p class="eyebrow section-label">{{ 'treasury.history' | t }}</p>
      <ul class="card rows" data-testid="treasury-history">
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
            (changed)="changed()"
          />
        </sq-sheet>
      }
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
    .bars {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      height: 120px;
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
    .bar-col small {
      text-align: center;
      color: var(--muted);
      font-size: 12px;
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

  protected readonly balance = signal(0);
  protected readonly opening = signal<Opening>({ amount: 0, monthKey: null });
  protected readonly summaries = signal<MonthSummary[]>([]);
  protected readonly moves = signal<Move[]>([]);
  protected readonly loaded = signal(false);
  protected readonly panel = signal<Panel | null>(null);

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
        height: (Math.abs(values[i]) / top) * 100,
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

  private async load(): Promise<void> {
    const load = ++this.loads;
    const [balance, opening, summaries, moves] = await Promise.all([
      this.store.balance(),
      this.store.opening(),
      this.months.summaries(),
      this.store.moves(),
    ]);
    if (load !== this.loads) {
      return;
    }
    this.balance.set(balance);
    this.opening.set(opening);
    this.summaries.set(summaries);
    this.moves.set(moves);
    this.loaded.set(true);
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
