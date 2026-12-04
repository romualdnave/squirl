import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MonthTotals, buildLines, monthTotals } from '../../budget/budget';
import { monthKey, monthName, monthOnly, monthToPrepare } from '../../budget/month-key';
import { carryDate } from '../../budget/treasury';
import { TreasuryStore } from '../../budget/treasury-store';
import { dayMonth } from '../../ui/dates';
import { MonthSummary, Months } from '../../budget/months';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { reloadOnChange } from '../../core/live';
import { WhatsNew } from '../../core/whats-new';
import { MoneyPipe } from '../../ui/money.pipe';
import { MessageKey } from '../../core/i18n/messages';
import { Sheet } from '../../ui/sheet';
import { Prepare } from './prepare';

/** The household home: the current month, the other months, the invitation. */
@Component({
  selector: 'sq-home',
  imports: [RouterLink, TranslatePipe, MoneyPipe, Sheet, Prepare],
  template: `
    @if (household(); as household) {
      <div class="title-row">
        <h1 data-testid="household-name">{{ household.name }}</h1>
        <a
          class="me"
          routerLink="/profile"
          [attr.aria-label]="'profile.open' | t"
          data-testid="profile-link"
          >{{ (me()?.displayName ?? '').charAt(0).toUpperCase() }}
          @if (notes.unread()) {
            <span class="dot" [attr.aria-label]="'notes.unread' | t"></span>
          }
        </a>
      </div>
      <p class="muted">{{ 'home.hello' | t: { name: me()?.displayName ?? '' } }}</p>

      <section class="card block">
        <h2>{{ 'home.members' | t }}</h2>
        <ul class="members" data-testid="members">
          @for (member of household.members; track member.userId) {
            <li>
              <span class="avatar">{{ member.displayName.charAt(0) }}</span>
              {{ member.displayName }}
              @if (member.userId === me()?.userId) {
                <span class="muted">({{ 'home.you' | t }})</span>
              }
            </li>
          }
        </ul>
      </section>

      @if (household.members.length < 2) {
        <section class="card block">
          <h2>{{ 'home.inviteTitle' | t }}</h2>
          @if (code(); as code) {
            <p class="muted">{{ 'home.inviteBody' | t }}</p>
            <p class="invite-link" data-testid="invite-link">{{ link() }}</p>
            <p class="muted" data-testid="invite-code">{{ 'home.inviteCode' | t: { code } }}</p>
            <button class="btn secondary" type="button" (click)="copy()">
              {{ (copied() ? 'home.inviteCopied' : 'home.inviteCopy') | t }}
            </button>
          } @else {
            <button class="btn primary" type="button" (click)="invite()" [disabled]="busy()">
              {{ 'home.inviteCreate' | t }}
            </button>
          }
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
        </section>
      }

      @if (featured(); as month) {
        <a class="card current" [routerLink]="['/month', month.key]" data-testid="current-month">
          <div class="top">
            <h2>{{ name(month.key) }}</h2>
            @if (month.key === today) {
              <span class="eyebrow">{{ 'home.current' | t }}</span>
            }
          </div>
          <p class="big">{{ month.paid | money: 'eur' }}</p>
          <p class="muted">{{ 'home.paidOf' | t: { budget: (month.budget | money: 'eur') } }}</p>
          <div class="bar"><i [style.width.%]="progress(month)"></i></div>
          @if (featuredTotals(); as totals) {
            <div class="facts">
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
          }
        </a>
      } @else if (summaries()) {
        <p class="muted">{{ 'home.noMonth' | t }}</p>
      }

      @if (treasury() !== null) {
        <a class="card treasury" routerLink="/treasury" data-testid="treasury-card">
          <span class="eyebrow">{{ 'treasury.card' | t }}</span>
          <p class="big" [class.bad]="treasury()! < 0">{{ treasury()! | money: 'eur' }}</p>
          @if (lastCarry(); as carry) {
            <p class="small">
              <b [class.good]="carry.delta > 0" [class.bad]="carry.delta < 0">{{
                carry.delta | money: 'signed'
              }}</b>
              {{
                'treasury.lastCarry' | t: { month: monthOnly(carry.key), date: carryOn(carry.key) }
              }}
            </p>
          }
          @if (nextCarry(); as key) {
            <p class="small muted">
              {{ 'treasury.nextCarry' | t: { month: monthOnly(key), date: carryOn(key) } }}
            </p>
          }
        </a>
      }

      @if (toPrepare(); as key) {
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
          (closed)="this.preparing.set(null)"
        >
          <sq-prepare
            [key]="preparing.key"
            [from]="preparing.from"
            (prepared)="openMonth(preparing.key)"
          />
        </sq-sheet>
      }

      @if (others().length) {
        <p class="eyebrow section-label">{{ 'home.otherMonths' | t }}</p>
        <ul class="card rows months">
          @for (month of others(); track month.id) {
            <li>
              <a [routerLink]="['/month', month.key]">
                <span>
                  <b>
                    {{ name(month.key) }}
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
                  <span [class]="month.delta < 0 ? 'bad' : 'good'">
                    @if (month.delta > 0) {
                      {{ 'home.under' | t: { amount: (month.delta | money: 'eur') } }}
                    } @else if (month.delta < 0) {
                      {{ 'home.overBudget' | t: { amount: (-month.delta | money: 'eur') } }}
                    } @else {
                      {{ 'home.onBudget' | t }}
                    }
                  </span>
                </span>
                <svg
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
    }
  `,
  styles: `
    .title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .me {
      position: relative;
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--pen);
      color: var(--paper);
      font-weight: 700;
      text-decoration: none;
    }
    .me .dot {
      position: absolute;
      top: 0;
      right: 0;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid var(--paper);
      background: var(--danger);
    }
    .block {
      padding: 16px;
      margin: 16px 0;
    }
    h2 {
      font-size: 18px;
      margin: 0 0 10px;
    }
    .members {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 8px;
    }
    .members li {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .avatar {
      display: inline-grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: var(--pen-soft);
      color: var(--pen-dark);
      font-weight: 700;
    }
    .current {
      display: block;
      padding: 16px;
      margin: 16px 0;
      color: inherit;
      text-decoration: none;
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
    .months a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      color: inherit;
      text-decoration: none;
    }
    .months a > span {
      display: flex;
      flex-direction: column;
    }
    .months b {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .lock {
      color: var(--muted);
    }
    .good {
      color: var(--pen-dark);
      font-size: 14px;
    }
    .bad {
      color: var(--danger);
      font-size: 14px;
    }
    .invite-link {
      overflow-wrap: anywhere;
      font-weight: 600;
    }
  `,
})
export class Home implements OnInit {
  private readonly auth = inject(Auth);
  private readonly months = inject(Months);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  private readonly households = inject(Households);
  private readonly document = inject(DOCUMENT);

  protected readonly notes = inject(WhatsNew);
  protected readonly household = this.households.current;
  protected readonly me = computed(() =>
    this.household()?.members.find((m) => m.userId === this.auth.user()?.id),
  );
  protected readonly today = monthKey(new Date());
  protected readonly summaries = signal<MonthSummary[] | null>(null);
  /** The current month, or the latest one when the current month does not exist. */
  protected readonly featured = computed(() => {
    const all = this.summaries() ?? [];
    return all.find((m) => m.key === this.today) ?? all[0] ?? null;
  });
  protected readonly featuredTotals = signal<MonthTotals | null>(null);
  protected readonly others = computed(() =>
    (this.summaries() ?? []).filter((m) => m.id !== this.featured()?.id),
  );
  protected readonly toPrepare = computed(() => {
    const all = this.summaries();
    return all
      ? monthToPrepare(
          all.map((m) => m.key),
          new Date(),
        )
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
  protected readonly code = signal<string | null>(null);
  protected readonly copied = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected readonly prepareError = signal<MessageKey | null>(null);

  protected readonly link = computed(() => {
    const location = this.document.location;
    return `${location.origin}${location.pathname}#/join/${this.code()}`;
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
    const [summaries, treasury] = await Promise.all([
      this.months.summaries(),
      this.treasuryStore.balance(),
    ]);
    if (load !== this.loads) {
      return;
    }
    this.summaries.set(summaries);
    this.treasury.set(treasury);
    const featured = this.featured();
    if (featured) {
      const data = await this.months.load(featured.key);
      if (data && load === this.loads) {
        this.featuredTotals.set(monthTotals(buildLines(data.lines, data.payments), data.receipts));
      }
    } else {
      this.featuredTotals.set(null);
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

  async invite(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      this.code.set(await this.households.createInvite());
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  async copy(): Promise<void> {
    await this.document.defaultView?.navigator.clipboard?.writeText(this.link()).catch(() => {});
    this.copied.set(true);
  }
}
