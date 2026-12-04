import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { buildLines, monthTotals } from '../../budget/budget';
import { monthName, monthOnly } from '../../budget/month-key';
import { MonthData, MonthIncome, Months } from '../../budget/months';
import { SplitMember, SplitMode, split, splitModes } from '../../budget/split';
import { errorMessage } from '../../core/errors';
import { Households, splitMembers } from '../../core/households';
import { Sheet } from '../../ui/sheet';
import { PlanMember } from '../household/plan-member';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountText } from '../../ui/amount';
import { MoneyPipe } from '../../ui/money.pipe';

const modeKeys: Record<SplitMode, MessageKey> = {
  prorata: 'split.prorata',
  equal: 'split.equal',
  manual: 'split.manual',
};

/** How the month's budget is split between the members. */
@Component({
  selector: 'sq-split',
  imports: [RouterLink, TranslatePipe, MoneyPipe, Sheet, PlanMember],
  template: `
    <nav class="topbar">
      <a [routerLink]="['/month', key()]" class="back">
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
        {{ monthTitle() }}
      </a>
    </nav>
    <h1>{{ 'split.title' | t }}</h1>

    @if (data(); as data) {
      <p class="muted" data-testid="split-budget">
        {{ 'split.budgetOf' | t: { month: monthLabel(), amount: (budget() | money: 'eur') } }}
      </p>

      <div class="modes" role="group" [attr.aria-label]="'split.mode' | t">
        @for (mode of modes; track mode) {
          <button
            type="button"
            [class.on]="data.splitMode === mode"
            [attr.aria-pressed]="data.splitMode === mode"
            [disabled]="data.locked || busy()"
            (click)="setMode(mode)"
          >
            {{ modeKey(mode) | t }}
          </button>
        }
      </div>

      @if (parts(); as parts) {
        <div class="shared" aria-hidden="true">
          @for (part of parts; track part.userId; let first = $first) {
            <i [class.first]="first" [style.width.%]="part.coefficient * 100"></i>
          }
        </div>
        <div class="shared-legend">
          @for (part of parts; track part.userId) {
            <span>{{ nameOf(part.userId) }} {{ percent(part.coefficient) }}</span>
          }
        </div>
      } @else {
        <p class="banner warn" role="status" data-testid="split-incomplete">
          {{ (data.splitMode === 'manual' ? 'split.manualIncomplete' : 'split.incomplete') | t }}
        </p>
      }

      @for (member of members(); track member.userId; let i = $index) {
        <section class="card member" [attr.data-member]="member.displayName">
          <div class="who">
            <span
              class="avatar"
              [class.second]="i > 0"
              [class.planned]="member.planned"
              aria-hidden="true"
              >{{ member.displayName.charAt(0) }}</span
            >
            <div class="name">
              <b>{{ member.displayName }}</b>
              @if (member.planned) {
                <small class="muted" data-testid="planned-note">{{ 'split.planned' | t }}</small>
              }
              @if (data.splitMode === 'prorata') {
                <span class="income">
                  <label [for]="'income-' + i">{{ 'split.income' | t }}</label>
                  <input
                    [id]="'income-' + i"
                    class="amount"
                    inputmode="decimal"
                    autocomplete="off"
                    [attr.aria-label]="'split.incomeOf' | t: { name: member.displayName }"
                    [value]="incomeText(member.userId)"
                    [disabled]="data.locked || busy()"
                    (change)="setIncome(member.userId, $any($event.target).value)"
                  />
                </span>
                @if (previousOf(member.userId); as previous) {
                  @if (!data.locked) {
                    <button
                      type="button"
                      class="previous"
                      [attr.aria-label]="
                        'split.takePrevious'
                          | t: { month: previousMonth(), amount: (previous | money: 'eur') }
                      "
                      (click)="takePrevious(member.userId, previous)"
                    >
                      {{
                        'split.previous' | t: { month: previousMonth(), amount: (previous | money) }
                      }}
                    </button>
                  }
                }
              }
              @if (data.splitMode === 'manual' && i === manualIndex()) {
                <span class="income">
                  <input
                    [id]="'share-' + i"
                    class="amount percent"
                    inputmode="decimal"
                    autocomplete="off"
                    [attr.aria-label]="'split.shareOf' | t: { name: member.displayName }"
                    [value]="shareText(member.userId)"
                    [disabled]="data.locked || busy()"
                    (change)="setManual(member.userId, $any($event.target).value)"
                  />
                  %
                </span>
              }
            </div>
            <b class="coef" data-testid="coefficient">{{
              partOf(member.userId) ? percent(partOf(member.userId)!.coefficient) : '—'
            }}</b>
          </div>
          <div class="to-pay">
            <span>{{ 'split.toPay' | t }}</span>
            <b data-testid="share">{{
              partOf(member.userId) ? (partOf(member.userId)!.share | money: 'eur') : '—'
            }}</b>
          </div>
        </section>
      }

      @if (alone()) {
        <section class="card alone" data-testid="alone-card">
          <h2>{{ 'split.aloneTitle' | t }}</h2>
          <p class="muted">{{ 'split.aloneBody' | t }}</p>
          <button class="btn secondary" type="button" (click)="planning.set(true)">
            {{ 'split.alonePlan' | t }}
          </button>
        </section>
      }

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <p class="hint">{{ 'split.note' | t }}</p>

      @if (planning()) {
        <sq-sheet [heading]="'plan.title' | t" (closed)="planning.set(false)">
          <sq-plan-member (done)="planning.set(false)" />
        </sq-sheet>
      }
    } @else if (data() === null) {
      <p class="muted">{{ 'month.notFound' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .modes {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      background: var(--line);
      border-radius: 14px;
      padding: 4px;
      margin: 16px 0;
    }
    .modes button {
      border: 0;
      background: none;
      border-radius: 10px;
      padding: 10px 0;
      font: inherit;
      color: var(--muted);
      cursor: pointer;
    }
    .modes button.on {
      background: var(--card);
      color: var(--ink);
      font-weight: 600;
    }
    .shared {
      display: flex;
      height: 10px;
      border-radius: 10px;
      overflow: hidden;
      background: var(--line-soft);
    }
    .shared i {
      background: #c8b27a;
    }
    .shared i.first {
      background: var(--pen);
    }
    .shared-legend {
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      color: var(--muted);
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
    .avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--pen);
      color: white;
      display: grid;
      place-items: center;
      font-weight: 700;
    }
    .avatar.second {
      background: #c8b27a;
      color: var(--ink);
    }
    .avatar.planned {
      background: none;
      border: 2px dashed #c8b27a;
    }
    .alone {
      padding: 14px 16px;
      margin-bottom: 12px;
    }
    .alone h2 {
      font-size: 17px;
      margin: 0 0 6px;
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
      font-size: 14px;
      color: var(--muted);
    }
    .income label {
      margin: 0;
      font-weight: 400;
    }
    .income input {
      margin: 0;
      width: 120px;
      padding: 6px 10px;
      text-align: right;
    }
    .income input.percent {
      width: 90px;
    }
    .previous {
      align-self: flex-start;
      border: 0;
      background: var(--line-soft);
      border-radius: 8px;
      padding: 2px 8px;
      font: inherit;
      font-size: 13px;
      color: var(--muted);
      cursor: pointer;
    }
    .coef {
      font-size: 22px;
      font-variant-numeric: tabular-nums;
    }
    .to-pay {
      display: flex;
      justify-content: space-between;
      border-top: 1px dashed var(--line-strong);
      margin-top: 12px;
      padding-top: 10px;
    }
    .to-pay b {
      color: var(--pen-dark);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Split {
  private readonly months = inject(Months);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);

  /** Route parameter: "2026-12". */
  readonly key = input.required<string>();

  protected readonly modes = splitModes;
  protected readonly modeKey = (mode: SplitMode) => modeKeys[mode];
  protected readonly data = signal<MonthData | null | undefined>(undefined);
  protected readonly incomes = signal<MonthIncome[]>([]);
  protected readonly previous = signal<{ key: string; incomes: MonthIncome[] } | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected readonly monthTitle = computed(() => monthName(this.key(), this.i18n.locale()));
  protected readonly monthLabel = computed(() => monthOnly(this.key(), this.i18n.locale()));
  protected readonly previousMonth = computed(() => {
    const key = this.previous()?.key;
    if (!key) return '';
    const [year, month] = key.split('-').map(Number);
    const text = new Intl.DateTimeFormat(this.i18n.locale(), { month: 'short' }).format(
      new Date(year, month - 1, 1),
    );
    return text.charAt(0).toUpperCase() + text.slice(1);
  });
  /** The members, then the planned member whose incomes are entered for them. */
  protected readonly members = computed(() => splitMembers(this.households.current()));
  /** A household of one with nobody planned: it may plan the second member here. */
  protected readonly alone = computed(() => {
    const household = this.households.current();
    return !!household && household.members.length === 1 && !household.planned;
  });
  protected readonly planning = signal(false);
  protected readonly budget = computed(() => {
    const data = this.data();
    return data ? monthTotals(buildLines(data.lines, data.payments), []).budget : 0;
  });
  private readonly splitMembers = computed<SplitMember[]>(() =>
    this.members().map((m) => {
      const entry = this.incomes().find((i) => i.userId === m.userId);
      return {
        userId: m.userId,
        income: entry?.income ?? null,
        manualShare: entry?.manualShare ?? null,
      };
    }),
  );
  protected readonly parts = computed(() => {
    const data = this.data();
    return data ? split(this.budget(), data.splitMode, this.splitMembers()) : null;
  });
  /** The member whose manual percentage is entered: the one who has one, else the first. */
  protected readonly manualIndex = computed(() =>
    Math.max(
      0,
      this.splitMembers().findIndex((m) => m.manualShare !== null),
    ),
  );

  private readonly percentFormat = computed(
    () =>
      new Intl.NumberFormat(this.i18n.locale(), {
        style: 'percent',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
  );

  constructor() {
    // The same component stays when only the month in the address changes.
    effect(() => {
      this.key();
      untracked(() => void this.load());
    });
    reloadOnChange(() => this.load());
  }

  /** Counts loads: only the latest one shows its result. */
  private loads = 0;

  private async load(): Promise<void> {
    const load = ++this.loads;
    const data = await this.months.load(this.key());
    if (data) {
      const [incomes, previous] = await Promise.all([
        this.months.incomes(data.id),
        this.months.previousIncomes(this.key()),
      ]);
      if (load !== this.loads) {
        return;
      }
      this.incomes.set(incomes);
      this.previous.set(previous);
    } else if (load !== this.loads) {
      return;
    }
    this.data.set(data);
  }

  protected nameOf(userId: string): string {
    return this.members().find((m) => m.userId === userId)?.displayName ?? '';
  }

  protected partOf(userId: string) {
    return this.parts()?.find((p) => p.userId === userId) ?? null;
  }

  protected percent(coefficient: number): string {
    return this.percentFormat().format(coefficient).replace(/[  ]/g, ' ');
  }

  protected incomeText(userId: string): string {
    const income = this.incomes().find((i) => i.userId === userId)?.income;
    return income === null || income === undefined ? '' : amountText(income, this.i18n.locale());
  }

  protected shareText(userId: string): string {
    const share = this.incomes().find((i) => i.userId === userId)?.manualShare;
    return share === null || share === undefined
      ? ''
      : formatCents(Math.round(share * 100), this.i18n.locale());
  }

  protected previousOf(userId: string): number | null {
    const income = this.previous()?.incomes.find((i) => i.userId === userId)?.income ?? null;
    const current = this.incomes().find((i) => i.userId === userId)?.income ?? null;
    return income !== null && income !== current ? income : null;
  }

  async setMode(mode: SplitMode): Promise<void> {
    const data = this.data();
    if (!data || data.splitMode === mode) {
      return;
    }
    await this.run(() => this.months.setSplitMode(data.id, mode));
  }

  async setIncome(userId: string, text: string): Promise<void> {
    const trimmed = text.trim();
    const cents = trimmed ? parseAmount(trimmed, this.i18n.locale()) : null;
    if (trimmed && (cents === null || cents < 0)) {
      this.error.set('error.amount');
      return;
    }
    await this.run(() => this.months.setIncome(this.data()!.id, userId, cents));
  }

  async takePrevious(userId: string, income: number): Promise<void> {
    await this.run(() => this.months.setIncome(this.data()!.id, userId, income));
  }

  async setManual(userId: string, text: string): Promise<void> {
    const trimmed = text.trim().replace(',', '.').replace('%', '').trim();
    const share = trimmed ? Number(trimmed) : null;
    if (share !== null && (!Number.isFinite(share) || share < 0 || share > 100)) {
      this.error.set('error.percent');
      return;
    }
    const others = this.members()
      .map((m) => m.userId)
      .filter((id) => id !== userId);
    await this.run(() =>
      this.months.setManualShare(
        this.data()!.id,
        userId,
        share === null ? null : Math.round(share * 100) / 100,
        others,
      ),
    );
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      await this.load();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
