import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { buildLines, monthTotals } from '../../budget/budget';
import { monthOnly } from '../../budget/month-key';
import { MonthData, MonthIncome, Months } from '../../budget/months';
import { PushRequest, RequestKind, requestFor } from '../../budget/requests';
import { SharePayment, ShareState, ShareStatus, shareStatus } from '../../budget/shares';
import { SplitMember, SplitMode, split, splitModes } from '../../budget/split';
import {
  SplitEdit,
  SplitSettings,
  manualStart,
  needsConfirm,
  parsePercent,
} from '../../budget/split-change';
import { today } from '../../budget/budget';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households, Member, splitMembers } from '../../core/households';
import { Sheet } from '../../ui/sheet';
import { PlanMember } from '../household/plan-member';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { spotlightTarget } from '../../ui/spotlight';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountText } from '../../ui/amount';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { dayMonth } from '../../ui/dates';
import { ShareConfirm, ShareToMark } from './share-confirm';
import { SplitConfirm } from './split-confirm';
import { SplitSkeleton } from './split-skeleton';

const stateKeys: Record<ShareState, MessageKey> = {
  due: 'share.due',
  partial: 'share.partial',
  paid: 'share.paid',
  over: 'share.over',
};

const modeKeys: Record<SplitMode, MessageKey> = {
  prorata: 'split.prorata',
  equal: 'split.equal',
  manual: 'split.manual',
};

const modeTitles: Record<SplitMode, MessageKey> = {
  prorata: 'splitChange.toProrata',
  equal: 'splitChange.toEqual',
  manual: 'splitChange.toManual',
};

/** An edit waiting for its confirmation. */
interface PendingEdit {
  edit: SplitEdit;
  title: string;
  /** The field it was typed in, put back when the edit is cancelled. */
  field?: { input: HTMLInputElement; text: string };
}

/** How the month's budget is split between the members. */
@Component({
  selector: 'sq-split',
  imports: [
    TranslatePipe,
    MoneyPipe,
    Sheet,
    PlanMember,
    ShareConfirm,
    SplitConfirm,
    SplitSkeleton,
    LoadError,
  ],
  template: `
    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (data(); as data) {
      <p class="muted appear" data-testid="split-budget">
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
        <div class="shared appear" aria-hidden="true">
          @for (part of parts; track part.userId; let first = $first) {
            <i [class.first]="first" [style.width.%]="part.coefficient * 100"></i>
          }
        </div>
        <div class="shared-legend appear">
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
        <section
          class="card member appear"
          [attr.data-member]="member.displayName"
          [attr.data-member-id]="member.userId"
        >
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
                  <span class="euro">
                    <input
                      [id]="'income-' + i"
                      class="amount"
                      inputmode="decimal"
                      autocomplete="off"
                      [attr.aria-label]="'split.incomeOf' | t: { name: member.displayName }"
                      [value]="incomeText(member.userId)"
                      [disabled]="data.locked || busy()"
                      (change)="setIncome(member.userId, $any($event.target))"
                    />
                  </span>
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
                    (change)="setManual(member.userId, $any($event.target))"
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
          @if (statusOf(member.userId); as status) {
            <div class="paid" data-testid="share-status" [attr.data-state]="status.state">
              <span class="pill" [class]="status.state">{{ stateKey(status.state) | t }}</span>
              @switch (status.state) {
                @case ('due') {
                  <button class="btn primary" type="button" (click)="mark(member, status)">
                    {{ (isMe(member) ? 'share.markMine' : 'share.markOther') | t }}
                  </button>
                }
                @case ('paid') {
                  <p class="when" data-testid="paid-on">{{ paidLine(member, status) }}</p>
                  <button
                    class="btn link"
                    type="button"
                    [disabled]="busy()"
                    (click)="cancel(status)"
                  >
                    {{ 'share.cancel' | t }}
                  </button>
                }
                @default {
                  @for (payment of status.payments; track payment.id) {
                    <div class="row">
                      <span>{{ paymentLabel(member, payment) }}</span>
                      <b>{{ payment.amount | money: 'eur' }}</b>
                    </div>
                  }
                  @if (status.state === 'partial') {
                    <div class="row total" data-testid="share-rest">
                      <span>{{ 'share.partial' | t }}</span>
                      <b>{{ status.rest | money: 'eur' }}</b>
                    </div>
                    <button class="btn primary" type="button" (click)="mark(member, status)">
                      {{ (isMe(member) ? 'share.markMineRest' : 'share.markOtherRest') | t }}
                    </button>
                  } @else {
                    <div class="row total bad" data-testid="share-over">
                      <span>{{ 'share.over' | t }}</span>
                      <b>{{ status.over | money: 'eur' }}</b>
                    </div>
                    <p class="when">
                      {{ 'share.overBody' | t: { amount: (status.over | money: 'eur') } }}
                    </p>
                    <div class="actions">
                      <button
                        class="btn secondary"
                        type="button"
                        [disabled]="busy()"
                        (click)="recovered(member, status)"
                      >
                        {{
                          isMe(member)
                            ? ('share.recoveredMine' | t)
                            : ('share.recoveredOther' | t: { name: member.displayName })
                        }}
                      </button>
                      <button
                        class="btn secondary"
                        type="button"
                        [disabled]="busy()"
                        (click)="keep(member, status)"
                      >
                        {{ 'share.keep' | t }}
                      </button>
                    </div>
                  }
                  <button
                    class="btn link"
                    type="button"
                    [disabled]="busy()"
                    (click)="cancel(status)"
                  >
                    {{ 'share.cancelLast' | t }}
                  </button>
                }
              }
            </div>
          }
          @if (requestOf(member); as request) {
            <div class="ask" data-testid="request">
              @if (request.at) {
                <p class="when" data-testid="requested">
                  {{ 'request.done' | t: { time: request.at } }}
                </p>
              } @else {
                <button
                  class="btn secondary"
                  type="button"
                  [disabled]="busy()"
                  (click)="ask(member, request.kind)"
                >
                  {{ (request.kind === 'income' ? 'request.income' : 'request.share') | t }}
                </button>
              }
            </div>
          }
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

      @if (pending() ? null : error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      @if (data.splitMode === 'prorata') {
        <p class="hint">{{ 'split.note' | t }}</p>
      }

      @if (pending(); as pending) {
        <sq-sheet [heading]="pending.title" (closed)="cancelEdit()">
          <sq-split-confirm
            [settings]="settings()"
            [edit]="pending.edit"
            [payments]="sharePayments()"
            [nameOf]="nameOfMember"
            [percent]="percentOf"
            [monthLabel]="monthLabel()"
            [busy]="busy()"
            [error]="error()"
            (confirmed)="confirmEdit($event)"
            (cancelled)="cancelEdit()"
          />
        </sq-sheet>
      }

      @if (marking(); as share) {
        <sq-sheet [heading]="'share.confirmTitle' | t" (closed)="marking.set(null)">
          <sq-share-confirm [share]="share" [monthLabel]="monthLabel()" (done)="marked()" />
        </sq-sheet>
      }

      @if (planning()) {
        <sq-sheet [heading]="'plan.title' | t" (closed)="planning.set(false)">
          <sq-plan-member (done)="planning.set(false)" />
        </sq-sheet>
      }
    } @else if (data() === null) {
      <p class="muted">{{ 'month.notFound' | t }}</p>
    } @else {
      <sq-split-skeleton />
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
      min-width: 0;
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
      padding-block: 6px;
      text-align: right;
    }
    /* Shrinks on a narrow phone, so that the coefficient stays inside the card. */
    .income .euro {
      flex: 0 1 140px;
    }
    .income .euro::after {
      right: 10px;
    }
    .income .euro > input {
      padding-left: 8px;
      padding-right: 26px;
    }
    .income .euro:lang(en)::after {
      right: auto;
      left: 10px;
    }
    .income .euro:lang(en) > input {
      padding-left: 24px;
      padding-right: 8px;
    }
    .income input.percent {
      width: 90px;
      padding-inline: 10px;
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
    .paid {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 10px;
    }
    .paid .btn,
    .ask .btn {
      margin: 0;
    }
    .ask {
      display: flex;
      flex-direction: column;
      margin-top: 10px;
    }
    .pill {
      align-self: flex-start;
      border-radius: 99px;
      padding: 2px 9px;
      font-size: 13px;
      font-weight: 700;
    }
    .pill.due,
    .pill.partial {
      background: var(--warn-soft);
      color: var(--warn);
    }
    .pill.paid {
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .pill.over {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .when {
      margin: 0;
      font-size: 14px;
      color: var(--muted);
    }
    .row {
      display: flex;
      justify-content: space-between;
      font-size: 14px;
      color: var(--muted);
    }
    .row b {
      font-variant-numeric: tabular-nums;
    }
    .row.total {
      color: var(--ink);
      font-weight: 600;
    }
    .row.bad {
      color: var(--danger);
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .actions .btn {
      flex: 1;
    }
  `,
})
export class Split {
  private readonly months = inject(Months);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);
  private readonly auth = inject(Auth);
  private readonly shapes = inject(ScreenShapes);

  /** Route parameter: "2026-12". */
  readonly key = input.required<string>();
  /** From a notification's link: "me" or "planned", whose card it is about. */
  readonly member = input<string>();

  protected readonly modes = splitModes;
  protected readonly modeKey = (mode: SplitMode) => modeKeys[mode];
  protected readonly data = signal<MonthData | null | undefined>(undefined);
  /** Why the split could not be loaded, when nothing shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly incomes = signal<MonthIncome[]>([]);
  protected readonly previous = signal<{ key: string; incomes: MonthIncome[] } | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  /** The month's share payments ("Part versée"). */
  protected readonly sharePayments = signal<SharePayment[]>([]);
  /** The month's requests to the other member (N8, N9). */
  protected readonly requests = signal<PushRequest[]>([]);
  /** The share being marked paid, in its confirmation sheet. */
  protected readonly marking = signal<ShareToMark | null>(null);
  /** The edit whose effect on paid shares is shown, before it applies. */
  protected readonly pending = signal<PendingEdit | null>(null);
  protected readonly nameOfMember = (userId: string) => this.nameOf(userId);
  protected readonly percentOf = (coefficient: number) => this.percent(coefficient);
  protected readonly stateKey = (state: ShareState) => stateKeys[state];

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
  protected readonly settings = computed<SplitSettings>(() => ({
    budget: this.budget(),
    mode: this.data()?.splitMode ?? 'prorata',
    members: this.splitMembers(),
  }));
  protected readonly parts = computed(() => {
    const { budget, mode, members } = this.settings();
    return this.data() ? split(budget, mode, members) : null;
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
      untracked(() => {
        this.data.set(undefined);
        void this.load();
      });
    });
    reloadOnChange(() => this.load());
    // Opened from a notification: on the card of the member it is about.
    spotlightTarget(() => {
      const member = this.member();
      if (!this.data() || !member) {
        return null;
      }
      const me = this.auth.user()?.id;
      const card = this.members().find((m) =>
        member === 'planned' ? m.planned : member === 'me' && m.userId === me,
      );
      return card ? `[data-member-id="${CSS.escape(card.userId)}"]` : null;
    });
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
      if (this.data()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  private async read(load: number): Promise<void> {
    const data = await this.months.load(this.key());
    if (data) {
      const [incomes, previous, sharePayments, requests] = await Promise.all([
        this.months.incomes(data.id),
        this.months.previousIncomes(this.key()),
        this.months.sharePayments(data.id),
        this.months.requests(data.id),
      ]);
      if (load !== this.loads) {
        return;
      }
      this.incomes.set(incomes);
      this.sharePayments.set(sharePayments);
      this.requests.set(requests);
      this.previous.set(previous);
    } else if (load !== this.loads) {
      return;
    }
    this.data.set(data);
    this.shapes.set('split', { members: this.members().length });
  }

  protected nameOf(userId: string): string {
    return this.members().find((m) => m.userId === userId)?.displayName ?? '';
  }

  protected partOf(userId: string) {
    return this.parts()?.find((p) => p.userId === userId) ?? null;
  }

  /** Where a member's share stands, once the split is complete. */
  protected statusOf(userId: string): ShareStatus | null {
    const part = this.partOf(userId);
    return part ? shareStatus(part.share, userId, this.sharePayments()) : null;
  }

  /**
   * What this member's card offers to ask them for, and when it was asked
   * today ("14:05"), if it was.
   */
  protected requestOf(member: Member): { kind: RequestKind; at: string | null } | null {
    const data = this.data();
    if (!data || data.locked) {
      return null;
    }
    const day = today();
    const kind = requestFor({
      monthKey: this.key(),
      today: day,
      source: data.source,
      splitMode: data.splitMode,
      mine: this.isMe(member),
      planned: !!member.planned,
      income: this.incomes().find((i) => i.userId === member.userId)?.income ?? null,
      share: this.statusOf(member.userId)?.state ?? null,
    });
    if (!kind) {
      return null;
    }
    const asked = this.requests()
      .filter((r) => r.kind === kind && r.toUser === member.userId && r.day === day)
      .at(-1);
    const at = asked
      ? new Intl.DateTimeFormat(this.i18n.locale(), { hour: '2-digit', minute: '2-digit' }).format(
          new Date(asked.requestedAt),
        )
      : null;
    return { kind, at };
  }

  protected async ask(member: Member, kind: RequestKind): Promise<void> {
    await this.run(() => this.months.requestReminder(this.data()!.id, member.userId, kind));
  }

  protected isMe(member: Member): boolean {
    return member.userId === this.auth.user()?.id;
  }

  private date(date: string): string {
    return dayMonth(date, this.i18n.locale());
  }

  /** "Versée le 2 janv. · marquée par Romuald". */
  protected paidLine(member: Member, status: ShareStatus): string {
    const last = status.payments.filter((p) => p.amount > 0).at(-1) ?? status.payments.at(-1);
    if (!last) {
      return '';
    }
    const line = this.i18n.t('share.paidOn', { date: this.date(last.paidOn) });
    return this.markedBy(member, last) ? `${line} · ${this.markedBy(member, last)}` : line;
  }

  /** "marquée par Romuald", when the other member marked it. */
  private markedBy(member: Member, payment: SharePayment): string {
    if (member.planned || !payment.createdBy || payment.createdBy === member.userId) {
      return '';
    }
    return this.i18n.t('share.markedBy', { name: this.nameOf(payment.createdBy) });
  }

  protected paymentLabel(member: Member, payment: SharePayment): string {
    const date = this.date(payment.paidOn);
    const line =
      payment.amount > 0
        ? this.i18n.t('share.paymentOn', { date })
        : payment.moveId
          ? this.i18n.t('share.keptOn', { date })
          : this.i18n.t('share.recoveredOn', { date });
    const by = this.markedBy(member, payment);
    return by ? `${line} · ${by}` : line;
  }

  protected mark(member: Member, status: ShareStatus): void {
    // The tap that left an income field opened its confirmation first.
    if (this.pending()) {
      return;
    }
    this.marking.set({
      monthId: this.data()!.id,
      userId: member.userId,
      name: member.displayName,
      mine: this.isMe(member),
      amount: status.rest,
      rest: status.state === 'partial',
    });
  }

  protected async marked(): Promise<void> {
    this.marking.set(null);
    await this.load();
  }

  /** Cancels the latest payment: the share goes back to what it was before. */
  protected async cancel(status: ShareStatus): Promise<void> {
    const last = status.payments.at(-1);
    if (last) {
      await this.run(() => this.months.removeSharePayment(last));
    }
  }

  /** The overpaid amount came back: a negative payment settles the share. */
  protected async recovered(member: Member, status: ShareStatus): Promise<void> {
    await this.run(() =>
      this.months.addSharePayment(this.data()!.id, member.userId, -status.over, today()),
    );
  }

  /** The overpaid amount stays in the shared account: a deposit settles the share. */
  protected async keep(member: Member, status: ShareStatus): Promise<void> {
    const label = this.i18n.t('share.keepLabel', {
      name: member.displayName,
      month: this.monthLabel(),
    });
    await this.run(() =>
      this.months.keepOverpayment(this.data()!.id, member.userId, status.over, label),
    );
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
    const settings = this.settings();
    const edit: SplitEdit = { mode };
    if (mode === 'manual') {
      // Starts from the month's percentage, so that the shares never go blank.
      const member = settings.members[this.manualIndex()];
      if (member) {
        const share = member.manualShare ?? manualStart(settings);
        edit.manual = { userId: member.userId, share };
      }
    }
    await this.propose({ edit, title: this.i18n.t(modeTitles[mode]) });
  }

  async setIncome(userId: string, input: HTMLInputElement): Promise<void> {
    const trimmed = input.value.trim();
    const cents = trimmed ? parseAmount(trimmed, this.i18n.locale()) : null;
    if (trimmed && (cents === null || cents < 0)) {
      this.error.set('error.amount');
      return;
    }
    await this.proposeIncome(userId, cents, { input, text: this.incomeText(userId) });
  }

  async takePrevious(userId: string, income: number): Promise<void> {
    await this.proposeIncome(userId, income);
  }

  private async proposeIncome(
    userId: string,
    income: number | null,
    field?: PendingEdit['field'],
  ): Promise<void> {
    const title = this.i18n.t('splitChange.income', { name: this.nameOf(userId) });
    await this.propose({ edit: { income: { userId, income } }, title, field });
  }

  async setManual(userId: string, input: HTMLInputElement): Promise<void> {
    const share = parsePercent(input.value);
    if (share === undefined) {
      this.error.set('error.percent');
      return;
    }
    await this.propose({
      edit: { manual: { userId, share } },
      title: this.i18n.t('splitChange.percent'),
      field: { input, text: this.shareText(userId) },
    });
  }

  /** Applies an edit, once confirmed when it changes shares already paid. */
  private async propose(pending: PendingEdit): Promise<void> {
    // The tap that left a field came after its own edit: that one goes first.
    if (this.pending()) {
      return;
    }
    if (needsConfirm(this.settings(), pending.edit, this.sharePayments())) {
      this.error.set(null);
      this.pending.set(pending);
      return;
    }
    await this.run(() => this.save(pending.edit));
  }

  protected cancelEdit(): void {
    const field = this.pending()?.field;
    if (field) {
      field.input.value = field.text;
    }
    this.pending.set(null);
    this.error.set(null);
  }

  protected async confirmEdit(edit: SplitEdit): Promise<void> {
    await this.run(() => this.save(edit));
    if (!this.error()) {
      this.pending.set(null);
    }
  }

  private async save(edit: SplitEdit): Promise<void> {
    const monthId = this.data()!.id;
    const { mode, income, manual } = edit;
    if (income) {
      await this.months.setIncome(monthId, income.userId, income.income);
    }
    // Before the mode, so that the manual split is never incomplete.
    if (manual) {
      const others = this.members()
        .map((m) => m.userId)
        .filter((id) => id !== manual.userId);
      await this.months.setManualShare(monthId, manual.userId, manual.share, others);
    }
    if (mode) {
      await this.months.setSplitMode(monthId, mode);
    }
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
