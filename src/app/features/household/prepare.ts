import {
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Carried, OneOff, PreparePlan, preparePlan } from '../../budget/prepare';
import { buildLines, monthTotals } from '../../budget/budget';
import { addMonths, monthName, monthOnly, monthShort } from '../../budget/month-key';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { formatCents, parseAmount } from '../../core/money';
import { amountText } from '../../ui/amount';
import { LoadError } from '../../ui/load-error';
import { MoneyPipe } from '../../ui/money.pipe';
import { Skeleton } from '../../ui/skeleton';
import { PrepareBudget } from './prepare-budget';

type Group = PreparePlan['groups'][number];

/**
 * Prepares a month from the one before it: every budget copied can be adjusted,
 * the lines with a comment first, and one-off lines taken back for this month.
 * The total stays in sight, and nothing is created before confirming.
 */
@Component({
  selector: 'sq-prepare',
  imports: [TranslatePipe, MoneyPipe, Skeleton, LoadError, PrepareBudget],
  template: `
    <p class="muted">{{ 'prepare.intro' | t: { month: fromName() } }}</p>

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (plan(); as plan) {
      @if (monthComment(); as comment) {
        <div class="comment" data-testid="previous-month-comment">
          <span class="eyebrow">{{ 'month.comment' | t }}</span>
          <p>{{ comment }}</p>
        </div>
      }

      @if (plan.commented.length) {
        <p class="eyebrow section-label">{{ 'prepare.commented' | t: { month: fromName() } }}</p>
        <ul class="card rows" data-testid="prepare-commented">
          @for (item of plan.commented; track item.line.id) {
            <li [attr.data-line]="item.line.label">
              <sq-prepare-budget
                [item]="item"
                [value]="item.editable ? text(item) : null"
                [month]="fromShort()"
                [invalid]="refused().has(item.line.id)"
                (valueChange)="setText(item, $event)"
              />
            </li>
          }
        </ul>
      }

      @if (plan.groups.length) {
        <p class="eyebrow section-label">
          {{ (plan.commented.length ? 'prepare.others' : 'prepare.lines') | t }}
        </p>
        <ul class="card rows" data-testid="prepare-others">
          @for (group of plan.groups; track group.category?.id ?? 'none') {
            <li>
              <button
                type="button"
                class="fold"
                [attr.aria-expanded]="isOpen(group)"
                (click)="toggle(group)"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 6l6 6-6 6" />
                </svg>
                <b>{{ group.category?.name ?? ('month.noCategory' | t) }}</b>
                <span class="count">{{ count(group) }}</span>
              </button>
              @if (isOpen(group)) {
                <ul class="rows inner">
                  @for (item of group.items; track item.line.id) {
                    <li [attr.data-line]="item.line.label">
                      <sq-prepare-budget
                        [item]="item"
                        [value]="text(item)"
                        [month]="fromShort()"
                        [invalid]="refused().has(item.line.id)"
                        (valueChange)="setText(item, $event)"
                      />
                    </li>
                  }
                </ul>
              }
            </li>
          }
        </ul>
      }

      @if (plan.oneOffs.length) {
        <p class="eyebrow section-label">{{ 'prepare.notCarried' | t: { month: toOnly() } }}</p>
        <ul class="card rows" data-testid="prepare-one-offs">
          @for (oneOff of plan.oneOffs; track oneOff.line.id) {
            <li [attr.data-line]="oneOff.line.label">
              @if (taken().has(oneOff.line.id)) {
                <sq-prepare-budget
                  [item]="{ line: oneOff.line, parent: null }"
                  [value]="oneOff.items[0].parent ? null : text(oneOff.items[0])"
                  [month]="fromShort()"
                  [invalid]="refused().has(oneOff.line.id)"
                  (valueChange)="setText(oneOff.items[0], $event)"
                >
                  <button
                    type="button"
                    class="take"
                    [attr.aria-label]="'prepare.leaveLine' | t: { line: oneOff.line.label }"
                    (click)="flip(oneOff)"
                  >
                    {{ 'prepare.leave' | t }}
                  </button>
                </sq-prepare-budget>
                @if (oneOff.items[0].parent) {
                  <ul class="rows inner">
                    @for (item of oneOff.items; track item.line.id) {
                      <li [attr.data-line]="item.line.label">
                        <sq-prepare-budget
                          [item]="item"
                          [nested]="true"
                          [value]="text(item)"
                          [month]="fromShort()"
                          [invalid]="refused().has(item.line.id)"
                          (valueChange)="setText(item, $event)"
                        />
                      </li>
                    }
                  </ul>
                }
              } @else {
                <div class="left">
                  <div>
                    <b>{{ oneOff.line.label }}</b>
                    @if (oneOff.line.comment; as comment) {
                      <i>{{ comment }}</i>
                    }
                    <span class="small">{{
                      'prepare.was' | t: { amount: (oneOff.budget | money), month: fromName() }
                    }}</span>
                  </div>
                  <button
                    type="button"
                    class="take"
                    [attr.aria-label]="'prepare.takeLine' | t: { line: oneOff.line.label }"
                    (click)="flip(oneOff)"
                  >
                    {{ 'prepare.take' | t }}
                  </button>
                </div>
              }
            </li>
          }
        </ul>
        <p class="hint">{{ 'prepare.notCarriedHint' | t }}</p>
      }
    } @else {
      <sq-skeleton>
        <div class="card rows">
          @for (width of [148, 112]; track width) {
            <div class="left">
              <span>
                <i class="sk" style="height: 13px; margin: 5px 0 6px" [style.width.px]="width"></i>
                <i class="sk" style="width: 170px; height: 11px; margin: 7px 0 6px"></i>
              </span>
              <i class="sk" style="width: 126px; height: 48px; border-radius: 12px"></i>
            </div>
          }
        </div>
      </sq-skeleton>
    }

    <div class="foot">
      @if (plan()) {
        <div class="sum" data-testid="prepare-total">
          <span>
            <b>{{ 'prepare.total' | t: { month: toOnly() } }}</b>
            <span class="small">{{ comparison() }}</span>
            @if (catchUp(); as amount) {
              <span class="small">{{ 'prepare.catchUp' | t: { amount: (amount | money) } }}</span>
            }
          </span>
          <b class="total">{{ total() | money }}</b>
        </div>
      }
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="button" (click)="confirm()" [disabled]="busy() || !plan()">
        {{ 'prepare.confirm' | t: { month: toName() } }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .comment {
      background: var(--warn-soft);
      border-radius: 14px;
      padding: 10px 14px;
      margin-top: 12px;
    }
    .comment .eyebrow {
      color: var(--warn);
    }
    .comment p {
      margin: 2px 0 0;
    }
    .fold {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      min-height: 52px;
      padding: 8px 14px;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .fold svg {
      flex: none;
      color: var(--muted);
      transition: transform 0.15s ease;
    }
    .fold[aria-expanded='true'] svg {
      transform: rotate(90deg);
    }
    .fold b {
      flex: 1;
      min-width: 0;
      font-weight: 600;
    }
    .count,
    .small {
      color: var(--muted);
      font-size: 13px;
    }
    .small {
      display: block;
    }
    .inner {
      border-top: 1px solid var(--line-soft);
    }
    .left {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
    }
    .left > div {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .left b {
      display: block;
      font-weight: 600;
    }
    .left div i {
      display: block;
      color: var(--muted);
      font-size: 14px;
    }
    .take {
      flex: none;
      min-height: 44px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--pen);
      font: inherit;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
    }
    sq-prepare-budget .take {
      display: block;
      margin-bottom: -8px;
    }
    /* Stays at the foot of the sheet, over its margins, while the lines scroll. */
    .foot {
      position: sticky;
      bottom: 0;
      z-index: 1;
      margin: 20px -20px 0;
      padding: 12px 20px calc(20px + env(safe-area-inset-bottom));
      border-top: 1px solid var(--line);
      background: var(--card);
    }
    .foot .btn {
      margin-top: 12px;
    }
    .sum {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .sum b {
      font-weight: 600;
    }
    .sum .total {
      font-size: 22px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  `,
})
export class Prepare implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The month to prepare. */
  readonly key = input.required<string>();
  /** The month it is prepared from: the latest one before it. */
  readonly from = input.required<string>();
  readonly prepared = output<void>();

  protected readonly plan = signal<PreparePlan | null>(null);
  /** Why the month before could not be read. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly monthComment = signal<string | null>(null);
  /** The budgets edited, as typed, by line id. */
  private readonly texts = signal<ReadonlyMap<string, string>>(new Map());
  /** The one-off lines taken back. */
  protected readonly taken = signal<ReadonlySet<string>>(new Set());
  /** The categories unfolded: none on arrival. */
  private readonly opened = signal<ReadonlySet<string>>(new Set());
  /** The lines whose amount was refused on confirming. */
  protected readonly refused = signal<ReadonlySet<string>>(new Set());
  /** What the month before had in all, in cents. */
  private readonly previousTotal = signal(0);
  /** A treasury catch-up that will be added to this month, in cents. */
  protected readonly catchUp = signal(0);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  protected readonly fromName = computed(() => monthOnly(this.from(), this.i18n.locale()));
  protected readonly fromShort = computed(() => monthShort(this.from(), this.i18n.locale()));
  protected readonly toOnly = computed(() => monthOnly(this.key(), this.i18n.locale()));
  protected readonly toName = computed(() => monthName(this.key(), this.i18n.locale(), true));

  /** Every budget the new month will have. */
  private readonly kept = computed<Carried[]>(() => {
    const plan = this.plan();
    return plan
      ? [
          ...plan.commented.filter((item) => item.editable),
          ...plan.groups.flatMap((group) => group.items),
          ...plan.oneOffs
            .filter((oneOff) => this.taken().has(oneOff.line.id))
            .flatMap((oneOff) => oneOff.items),
        ]
      : [];
  });
  /** An amount being typed counts once it is valid. */
  protected readonly total = computed(() =>
    this.kept().reduce((sum, item) => sum + (this.cents(item) ?? item.line.budget), this.catchUp()),
  );

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(null);
    try {
      const data = await this.months.load(this.from());
      // The catch-up of a closed month goes to the one right after it.
      const catchUp =
        data && addMonths(this.from(), 1) === this.key()
          ? (await this.months.catchUp(data.id)).amount
          : null;
      this.catchUp.set(catchUp ?? 0);
      this.monthComment.set(data?.comment ?? null);
      this.previousTotal.set(monthTotals(buildLines(data?.lines ?? [], []), []).budget);
      this.plan.set(preparePlan(data?.lines ?? [], data?.categories ?? []));
    } catch (error) {
      this.failed.set(errorMessage(error));
    }
  }

  protected text(item: Carried): string {
    return this.texts().get(item.line.id) ?? amountText(item.line.budget, this.i18n.locale());
  }

  protected setText(item: Carried, text: string): void {
    this.texts.update((texts) => new Map(texts).set(item.line.id, text));
    this.refused.set(new Set());
    this.error.set(null);
  }

  /** The budget entered for a line, in cents; null when it is not valid. */
  private cents(item: Carried): number | null {
    const text = this.texts().get(item.line.id);
    if (text === undefined) {
      return item.line.budget;
    }
    const cents = parseAmount(text, this.i18n.locale());
    return cents === null || cents < 0 ? null : cents;
  }

  protected isOpen(group: Group): boolean {
    return this.opened().has(group.category?.id ?? 'none');
  }

  protected toggle(group: Group): void {
    const id = group.category?.id ?? 'none';
    this.opened.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  }

  /** "3 lines", or "1 changed" once a budget differs. */
  protected count(group: Group): string {
    const changed = group.items.filter((item) => this.cents(item) !== item.line.budget).length;
    if (changed) {
      return this.i18n.t(changed === 1 ? 'prepare.changedOne' : 'prepare.changedMany', {
        count: changed,
      });
    }
    const count = group.items.length;
    return this.i18n.t(count === 1 ? 'categories.linesOne' : 'categories.linesMany', { count });
  }

  /** Takes a one-off line back, or leaves it out again with its budget as it was. */
  protected flip(oneOff: OneOff): void {
    const id = oneOff.line.id;
    this.taken.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
    this.texts.update((texts) => {
      const next = new Map(texts);
      oneOff.items.forEach((item) => next.delete(item.line.id));
      return next;
    });
    this.refused.set(new Set());
    this.error.set(null);
  }

  protected comparison(): string {
    const difference = this.total() - this.previousTotal();
    const month = this.fromName();
    if (!difference) {
      return this.i18n.t('prepare.same', { month });
    }
    return this.i18n.t(difference > 0 ? 'prepare.more' : 'prepare.less', {
      month,
      amount: formatCents(Math.abs(difference), this.i18n.locale(), { currency: true }),
    });
  }

  async confirm(): Promise<void> {
    const refused = this.kept().filter((item) => this.cents(item) === null);
    if (refused.length) {
      const ids = new Set(refused.map((item) => item.line.id));
      this.refused.set(ids);
      this.error.set('error.amount');
      // The field to correct must be in sight.
      const folded = (this.plan()?.groups ?? [])
        .filter((group) => group.items.some((item) => ids.has(item.line.id)))
        .map((group) => group.category?.id ?? 'none');
      this.opened.update((opened) => new Set([...opened, ...folded]));
      afterNextRender(
        () =>
          this.host.nativeElement.querySelector<HTMLInputElement>('input[aria-invalid]')?.focus(),
        { injector: this.injector },
      );
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.prepare(this.key(), {
        budgets: new Map(
          this.kept()
            .filter((item) => this.cents(item) !== item.line.budget)
            .map((item) => [item.line.id, this.cents(item)!]),
        ),
        takenBack: [...this.taken()],
      });
      this.prepared.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
