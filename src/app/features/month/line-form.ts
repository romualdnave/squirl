import { Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Kind, LineView, Category } from '../../budget/budget';
import { LineDraft, Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { parseAmount } from '../../core/money';
import { amountText, amountValidator } from '../../ui/amount';
import { FieldError } from '../../ui/field-error';

const kinds: Kind[] = ['charge', 'envelope', 'saving', 'pot'];

/**
 * Adds or edits a line, or a sub-line when `parent` is set (new sub-line) or
 * the edited line has a parent. A sub-line has no kind, category or carry-over
 * of its own: it follows its line.
 */
@Component({
  selector: 'sq-line-form',
  imports: [ReactiveFormsModule, TranslatePipe, FieldError],
  template: `
    <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <label for="line-label">{{ 'line.label' | t }}</label>
      <input id="line-label" formControlName="label" autocomplete="off" />
      <sq-field-error [control]="form.controls.label" [submitted]="submitted()" />

      @if (!isSub()) {
        <p class="label" id="line-kind">{{ 'line.kind' | t }}</p>
        <div class="kinds" role="radiogroup" aria-labelledby="line-kind">
          @for (kind of kinds; track kind) {
            <label class="kind" [class.on]="form.controls.kind.value === kind">
              <input type="radio" formControlName="kind" [value]="kind" />
              <b>{{ kindKey(kind) | t }}</b>
              <span>{{ kindKey(kind, 'Hint') | t }}</span>
            </label>
          }
        </div>

        <label for="line-category">{{ 'line.category' | t }}</label>
        <select id="line-category" formControlName="categoryId">
          <option value="">{{ 'line.noCategory' | t }}</option>
          @for (category of categories(); track category.id) {
            <option [value]="category.id">{{ category.name }}</option>
          }
        </select>
      }

      @if (hasChildren()) {
        <p class="hint">{{ 'line.budgetFromSubLines' | t }}</p>
      } @else {
        <label for="line-budget">{{ 'line.budget' | t }}</label>
        <span class="euro">
          <input
            id="line-budget"
            class="amount"
            formControlName="budget"
            inputmode="decimal"
            autocomplete="off"
          />
        </span>
        <sq-field-error [control]="form.controls.budget" [submitted]="submitted()" />
        @if (!isSub() && form.controls.kind.value === 'pot') {
          <label class="check">
            <input type="checkbox" formControlName="yearly" />
            {{ 'line.yearly' | t }}
          </label>
        }
      }

      <label for="line-comment">{{ 'line.comment' | t }}</label>
      <textarea id="line-comment" formControlName="comment" rows="2"></textarea>
      <p class="hint">{{ 'line.commentHint' | t }}</p>

      @if (!isSub()) {
        <label class="check">
          <input type="checkbox" formControlName="recurring" />
          <span>
            {{ 'line.recurring' | t }}
            <small class="hint">{{ 'line.recurringHint' | t }}</small>
          </span>
        </label>
      }

      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn primary" type="submit" [disabled]="busy()">
        {{ line() ? ('line.save' | t) : ('line.add' | t: { month: monthLabel() }) }}
      </button>
      @if (line()) {
        <button class="btn link danger" type="button" (click)="remove()" [disabled]="busy()">
          {{ (confirming() ? 'line.confirmDelete' : 'line.delete') | t }}
        </button>
      }
    </form>
  `,
  styles: `
    :host {
      display: block;
    }
    .kinds {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .kind {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      background: var(--card);
      cursor: pointer;
    }
    .kind input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .kind b {
      font-size: 15px;
    }
    .kind span {
      font-weight: 400;
      font-size: 13px;
      color: var(--muted);
    }
    .kind.on {
      border-color: var(--pen);
      box-shadow: inset 0 0 0 1px var(--pen);
    }
    .kind.on b {
      color: var(--pen-dark);
    }
    .kind:has(input:focus-visible) {
      outline: 2px solid var(--pen);
    }
    .amount {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class LineForm implements OnInit {
  private readonly months = inject(Months);
  private readonly i18n = inject(I18n);

  readonly monthId = input.required<string>();
  /** "décembre", for "Add to décembre". */
  readonly monthLabel = input('');
  readonly categories = input<Category[]>([]);
  /** The line to edit, if any. */
  readonly line = input<LineView | null>(null);
  /** The line a new sub-line goes under, if any. */
  readonly parent = input<LineView | null>(null);
  readonly nextPosition = input(0);

  readonly changed = output<void>();

  protected readonly kinds = kinds;
  protected readonly kindKey = (kind: Kind, suffix = '') => `kind.${kind}${suffix}` as MessageKey;
  protected readonly form = inject(NonNullableFormBuilder).group({
    label: ['', [Validators.required]],
    kind: ['charge' as Kind],
    categoryId: [''],
    budget: ['', [amountValidator({ min: 0, locale: this.i18n.locale })]],
    yearly: [false],
    comment: [''],
    recurring: [true],
  });
  protected readonly isSub = computed(() => !!this.parent() || !!this.line()?.line.parentId);
  protected readonly hasChildren = computed(() => (this.line()?.children.length ?? 0) > 0);
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly confirming = signal(false);
  protected readonly error = signal<MessageKey | null>(null);

  ngOnInit(): void {
    const view = this.line();
    if (view) {
      this.form.patchValue({
        label: view.line.label,
        kind: view.line.kind,
        categoryId: view.line.categoryId ?? '',
        budget: amountText(view.line.budget, this.i18n.locale()),
        comment: view.line.comment ?? '',
        recurring: view.line.recurring,
      });
    }
  }

  private draft(): LineDraft {
    const value = this.form.getRawValue();
    let budget = parseAmount(value.budget, this.i18n.locale()) ?? 0;
    if (value.yearly && value.kind === 'pot') {
      budget = Math.round(budget / 12);
    }
    return {
      label: value.label.trim(),
      kind: value.kind,
      categoryId: value.categoryId || null,
      budget,
      comment: value.comment.trim() || null,
      recurring: value.recurring,
    };
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid || this.busy()) {
      return;
    }
    const draft = this.draft();
    const line = this.line();
    const parent = this.parent();
    await this.run(async () => {
      if (line) {
        const { label, budget, comment } = draft;
        const patch: Partial<LineDraft> = this.isSub()
          ? { label, budget, comment }
          : this.hasChildren()
            ? { ...draft, budget: undefined }
            : draft;
        await this.months.updateLine(line.line.id, patch);
      } else if (parent) {
        const id = await this.months.addSubLine(
          parent.line.id,
          draft.label,
          draft.budget,
          this.i18n.t('line.other'),
        );
        if (draft.comment) {
          await this.months.updateLine(id, { comment: draft.comment });
        }
      } else {
        await this.months.addLine(this.monthId(), draft, this.nextPosition());
      }
      this.changed.emit();
    });
  }

  async remove(): Promise<void> {
    const line = this.line();
    if (!line) {
      return;
    }
    if (!this.confirming()) {
      this.confirming.set(true);
      return;
    }
    await this.run(async () => {
      await this.months.deleteLine(line.line.id);
      this.changed.emit();
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
