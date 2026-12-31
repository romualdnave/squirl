import { Component, DestroyRef, OnInit, computed, effect, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MonthTotals, buildLines, monthTotals } from '../../budget/budget';
import { monthKey, monthName, monthOnly, monthToPrepare } from '../../budget/month-key';
import { carryDate } from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { dayMonth, dayTime } from '../../ui/dates';
import { MonthSummary, Months } from '../../budget/months';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households, Invite } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { MoneyPipe } from '../../ui/money.pipe';
import { MessageKey } from '../../core/i18n/messages';
import { LoadError } from '../../ui/load-error';
import { Sheet } from '../../ui/sheet';
import { HomeSkeleton } from './home-skeleton';
import { Prepare } from './prepare';
import { PushCard } from './push-card';

/** The household home: the current month, the treasury, the other months. */
@Component({
  selector: 'sq-home',
  imports: [
    RouterLink,
    TranslatePipe,
    MoneyPipe,
    Sheet,
    Prepare,
    PushCard,
    HomeSkeleton,
    LoadError,
  ],
  template: `
    @if (household(); as household) {
      <div class="title">
        <h1 data-testid="household-name">{{ household.name }}</h1>
        <a
          routerLink="/household"
          class="settings"
          data-testid="settings-link"
          [attr.aria-label]="'settings.title' | t"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
            />
          </svg>
        </a>
      </div>

      @if (household.members.length < 2) {
        <a class="card reminder" routerLink="/household" data-testid="household-reminder">
          <span class="avatar planned" aria-hidden="true">{{
            planned()?.displayName?.charAt(0) ?? '+'
          }}</span>
          <span class="reminder-text">
            <b>
              @if (planned(); as planned) {
                {{ 'home.reminderPlanned' | t: { name: planned.displayName } }}
              } @else if (invitation()) {
                {{ 'home.reminderInvited' | t }}
              } @else {
                {{ 'home.duoTitle' | t }}
              }
            </b>
            <span class="muted">
              @if (invitation()) {
                {{ 'home.reminderExpires' | t: { date: expiry() } }}
              } @else if (planned(); as planned) {
                {{ 'home.reminderLater' | t: { name: planned.displayName } }}
              } @else {
                {{ 'home.reminderDuo' | t }}
              }
            </span>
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
      }

      @if (other(); as other) {
        <sq-push-card [other]="other.displayName" />
      }

      @if (failed(); as error) {
        <sq-load-error [error]="error" (retry)="load()" />
      } @else if (!summaries()) {
        <sq-home-skeleton />
      }

      @if (featured(); as month) {
        <a class="card current" [routerLink]="['/month', month.key]" data-testid="current-month">
          <div class="top">
            <h2 class="appear">{{ name(month.key) }}</h2>
            @if (month.key === today) {
              <span class="eyebrow appear">{{ 'home.current' | t }}</span>
            }
          </div>
          <p class="big appear">{{ month.paid | money: 'eur' }}</p>
          <p class="muted appear">
            {{ 'home.paidOf' | t: { budget: (month.budget | money: 'eur') } }}
          </p>
          <div class="bar"><i [style.width.%]="progress(month)"></i></div>
          @if (featuredTotals(); as totals) {
            <div class="facts appear">
              <span class="pill ok">{{
                'home.settled' | t: { settled: totals.settled, lines: totals.lines }
              }}</span>
              @if (totals.todo) {
                <span class="pill todo">{{ 'home.toPay' | t: { count: totals.todo } }}</span>
              }
              @if (totals.over) {
                <span class="pill over">{{ 'home.overCount' | t: { count: totals.over } }}</span>
              }
            </div>
          } @else if (!totalsRead()) {
            <div class="facts" aria-hidden="true">
              <i class="sk pill" style="width: 162px; height: 23.5px"></i>
              <i class="sk pill" style="width: 78px; height: 23.5px"></i>
            </div>
          }
        </a>
        @if (upcoming(); as next) {
          <a class="card link-row" [routerLink]="['/month', next.key]" data-testid="next-month">
            <svg
              class="icon"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M12.5 20h8" />
              <path d="M16.4 3.9a2.1 2.1 0 0 1 3 3L7.5 18.8l-4 1 1-4z" />
            </svg>
            <span class="row-text">
              <b class="appear">{{ name(next.key) }}</b>
              <span class="muted appear">{{
                'home.nextPlanned' | t: { budget: (next.budget | money: 'eur') }
              }}</span>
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
        } @else if (nextToPrepare(); as key) {
          <button
            class="card link-row"
            type="button"
            (click)="prepare(key)"
            data-testid="prepare-next-month"
          >
            <svg
              class="icon"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span class="row-text">
              <b class="prepare-label appear">{{
                'home.prepare' | t: { month: name(key, true) }
              }}</b>
              <span class="muted appear">{{
                'home.prepareFrom' | t: { month: monthOnly(month.key) }
              }}</span>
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
          </button>
        }
        <a class="card link-row last" routerLink="/months" data-testid="all-months-link">
          <svg
            class="icon"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
            <path d="M3.5 10h17M8 3v4M16 3v4" />
          </svg>
          <span class="row-text">
            <b>{{ 'months.title' | t }}</b>
            <span class="muted appear">{{ monthsCount() }}</span>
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
      } @else if (summaries()) {
        <p class="muted">{{ 'home.noMonth' | t }}</p>
      }

      @if (currentToPrepare(); as key) {
        <button class="btn primary" type="button" (click)="prepare(key)" [disabled]="busy()">
          +
          {{
            (summaries()?.length ? 'home.prepare' : 'home.start') | t: { month: name(key, true) }
          }}
        </button>
        @if (prepareError(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
      }

      @if (preparing(); as preparing) {
        <sq-sheet
          [heading]="'prepare.title' | t: { month: name(preparing.key, true) }"
          [flush]="true"
          (closed)="this.preparing.set(null)"
        >
          <sq-prepare
            [key]="preparing.key"
            [from]="preparing.from"
            (prepared)="openMonth(preparing.key)"
          />
        </sq-sheet>
      }

      @if (treasury() !== null) {
        <a class="card treasury" routerLink="/treasury" data-testid="treasury-card">
          <span class="eyebrow">{{ 'treasury.card' | t }}</span>
          <p class="big appear" [class.bad]="treasury()! < 0">{{ treasury()! | money: 'eur' }}</p>
          @if (lastCarry(); as carry) {
            <p class="small appear">
              <b [class.good]="carry.delta > 0" [class.bad]="carry.delta < 0">{{
                carry.delta | money: 'signed'
              }}</b>
              {{
                'treasury.lastCarry' | t: { month: monthOnly(carry.key), date: carryOn(carry.key) }
              }}
            </p>
          }
          @if (nextCarry(); as key) {
            <p class="small muted appear">
              {{ 'treasury.nextCarry' | t: { month: monthOnly(key), date: carryOn(key) } }}
            </p>
          }
        </a>
      }
    }
  `,
  styles: `
    h2 {
      font-size: 18px;
      margin: 0 0 10px;
    }
    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 24px 0 0;
    }
    .title h1 {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .settings {
      display: grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      margin-right: -10px;
      border-radius: 50%;
      color: var(--ink);
    }
    .reminder {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 16px 0;
      padding: 12px 16px;
      color: inherit;
      text-decoration: none;
    }
    .reminder-text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      line-height: 1.35;
    }
    .reminder-text b {
      font-weight: 600;
    }
    .reminder-text .muted {
      font-size: 14px;
    }
    .chevron {
      flex: none;
      color: var(--muted);
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      flex: none;
      box-sizing: border-box;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      border: 2px dashed var(--pen);
      color: var(--pen-dark);
      font-weight: 700;
    }
    .current {
      display: block;
      padding: 16px;
      margin: 16px 0 0;
      border-bottom-color: var(--line-soft);
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
      color: inherit;
      text-decoration: none;
    }
    /* The rows under the current month, in the same card. */
    .link-row {
      display: flex;
      align-items: center;
      gap: 14px;
      width: 100%;
      min-height: 64px;
      margin: 0;
      padding: 12px 16px;
      border-top: 0;
      border-bottom-color: var(--line-soft);
      border-radius: 0;
      color: inherit;
      font: inherit;
      text-align: left;
      text-decoration: none;
    }
    button.link-row {
      cursor: pointer;
    }
    .link-row.last {
      margin-bottom: 16px;
      border-bottom-color: var(--line);
      border-bottom-left-radius: var(--radius);
      border-bottom-right-radius: var(--radius);
    }
    .prepare-label {
      color: var(--pen-dark);
    }
    .icon {
      flex: none;
      color: var(--pen);
    }
    .row-text {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
      line-height: 1.35;
    }
    .row-text .muted {
      font-size: 14px;
    }
    .treasury {
      display: block;
      padding: 16px;
      margin: 16px 0;
      color: inherit;
      text-decoration: none;
    }
    .treasury .big {
      margin-top: 4px;
    }
    .treasury .small {
      font-size: 14px;
      margin: 6px 0 0;
    }
    .good {
      color: var(--pen-dark);
    }
    .bad {
      color: var(--danger);
    }
    .current .top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
    }
    .current h2 {
      margin: 0;
    }
    .big {
      font: 800 32px var(--font-title);
      letter-spacing: -0.02em;
      margin: 10px 0 0;
      font-variant-numeric: tabular-nums;
    }
    .current .muted {
      margin: 0;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 12px;
    }
    .pill {
      border-radius: 99px;
      padding: 2px 10px;
      font-size: 13px;
      font-weight: 700;
    }
    .pill.ok {
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .pill.todo {
      background: var(--warn-soft);
      color: var(--warn);
    }
    .pill.over {
      background: var(--danger-soft);
      color: var(--danger);
    }
  `,
})
export class Home implements OnInit {
  private readonly auth = inject(Auth);
  private readonly months = inject(Months);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly households = inject(Households);

  protected readonly household = this.households.current;
  /** The other member, once the household has its two members. */
  protected readonly other = computed(
    () => this.household()?.members.find((m) => m.userId !== this.auth.user()?.id) ?? null,
  );
  protected readonly today = monthKey(new Date());
  protected readonly summaries = signal<MonthSummary[] | null>(null);
  /** The current month, or the latest one when the current month does not exist. */
  protected readonly featured = computed(() => {
    const all = this.summaries() ?? [];
    return all.find((m) => m.key === this.today) ?? all[0] ?? null;
  });
  protected readonly featuredTotals = signal<MonthTotals | null>(null);
  /** Whether `featuredTotals` was read, or could not be. */
  protected readonly totalsRead = signal(false);
  /** Why the home could not be loaded, when nothing shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  private readonly shapes = inject(ScreenShapes);
  /** "4 mois, depuis septembre 2026", under "Tous les mois". */
  protected readonly monthsCount = computed(() => {
    const all = this.summaries() ?? [];
    const first = all.at(-1);
    if (!first) {
      return '';
    }
    return this.i18n.t(all.length === 1 ? 'home.allMonthsOne' : 'home.allMonthsMany', {
      count: all.length,
      month: this.name(first.key, true),
    });
  });
  private readonly toPrepare = computed(() => {
    const all = this.summaries();
    return all
      ? monthToPrepare(
          all.map((m) => m.key),
          new Date(),
        )
      : null;
  });
  /** The current month, when it was not prepared: a button of its own. */
  protected readonly currentToPrepare = computed(() => {
    const key = this.toPrepare();
    return key === this.today ? key : null;
  });
  /** The next month, once it can be prepared: a row under the current month. */
  protected readonly nextToPrepare = computed(() => {
    const key = this.toPrepare();
    return key === this.today ? null : key;
  });
  /** The next month once prepared, in the same row. */
  protected readonly upcoming = computed(() => {
    const all = this.summaries() ?? [];
    return this.featured()?.key === this.today
      ? (all.filter((m) => m.key > this.today).at(-1) ?? null)
      : null;
  });
  private readonly treasuryStore = inject(TreasuryStore);
  /** The treasury balance in cents, once loaded. */
  protected readonly treasury = signal<number | null>(null);
  /** The latest closed month: its delta was the last carry-over. */
  protected readonly lastCarry = computed(
    () => (this.summaries() ?? []).find((m) => m.closed) ?? null,
  );
  /** The latest open month, whose delta will be carried over next. */
  protected readonly nextCarry = computed(
    () => (this.summaries() ?? []).filter((m) => !m.closed).at(-1)?.key ?? null,
  );
  protected readonly planned = computed(() => this.household()?.planned ?? null);
  /** The valid invitation, for the reminder; it goes away when it expires. */
  protected readonly invitation = signal<Invite | null>(null);
  protected readonly expiry = computed(() => {
    const invitation = this.invitation();
    return invitation ? dayTime(new Date(invitation.expiresAt), this.i18n.locale()) : '';
  });
  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly busy = signal(false);
  protected readonly prepareError = signal<MessageKey | null>(null);

  constructor() {
    reloadOnChange(() => this.load());
    inject(DestroyRef).onDestroy(() => this.showInvitation(null));
    // The placeholders of the next opening keep room for the same cards.
    effect(() => {
      const household = this.household();
      if (!household || !this.summaries() || !this.totalsRead()) {
        return;
      }
      const totals = this.featuredTotals();
      this.shapes.set('home', {
        ...this.shapes.get('home'),
        reminder: household.members.length < 2,
        push: !!this.other() && this.shapes.get('home').push,
        month: !!this.featured(),
        pills: totals ? 1 + (totals.todo ? 1 : 0) + (totals.over ? 1 : 0) : 0,
        next: !!this.upcoming() || !!this.nextToPrepare(),
        prepare: !!this.currentToPrepare(),
        lastCarry: !!this.lastCarry(),
        nextCarry: !!this.nextCarry(),
      });
    });
  }

  /** Shows the invitation until it expires. */
  private showInvitation(invitation: Invite | null): void {
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
    this.invitation.set(invitation);
    if (invitation) {
      const left = new Date(invitation.expiresAt).getTime() - Date.now();
      this.expiryTimer = setTimeout(() => this.showInvitation(null), Math.max(0, left));
    }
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
      if (this.summaries()) {
        throw error;
      }
      this.failed.set(errorMessage(error));
    }
  }

  private async read(load: number): Promise<void> {
    const [summaries, treasury, invitation] = await Promise.all([
      this.months.summaries(),
      this.treasuryStore.balance(),
      (this.household()?.members.length ?? 0) < 2
        ? this.households.invite().catch(() => null)
        : Promise.resolve(null),
    ]);
    if (load !== this.loads) {
      return;
    }
    if (invitation?.code !== this.invitation()?.code) {
      this.showInvitation(invitation);
    }
    this.summaries.set(summaries);
    this.treasury.set(treasury);
    const featured = this.featured();
    try {
      if (featured) {
        const data = await this.months.load(featured.key);
        if (data && load === this.loads) {
          this.featuredTotals.set(
            monthTotals(buildLines(data.lines, data.payments), data.receipts),
          );
        }
      } else {
        this.featuredTotals.set(null);
      }
    } finally {
      if (load === this.loads) {
        this.totalsRead.set(true);
      }
    }
  }

  protected monthOnly(key: string): string {
    return monthOnly(key, this.i18n.locale());
  }

  protected carryOn(key: string): string {
    return dayMonth(carryDate(key), this.i18n.locale(), true);
  }

  protected name(key: string, inSentence = false): string {
    return monthName(key, this.i18n.locale(), inSentence);
  }

  protected progress(month: MonthSummary): number {
    return month.budget > 0 ? Math.max(0, Math.min(100, (month.paid / month.budget) * 100)) : 0;
  }

  /** The month being prepared from an earlier one, in its sheet. */
  protected readonly preparing = signal<{ key: string; from: string } | null>(null);

  protected async openMonth(key: string): Promise<void> {
    this.preparing.set(null);
    await this.router.navigate(['/month', key]);
  }

  async prepare(key: string): Promise<void> {
    const from = (this.summaries() ?? [])
      .map((m) => m.key)
      .filter((k) => k < key)
      .sort()
      .at(-1);
    if (from) {
      this.preparing.set({ key, from });
      return;
    }
    this.busy.set(true);
    this.prepareError.set(null);
    try {
      await this.months.prepare(key);
      await this.router.navigate(['/month', key]);
    } catch (error) {
      this.prepareError.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
