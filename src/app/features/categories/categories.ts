import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { debounceTime, tap } from 'rxjs';
import {
  CategoryItem,
  Categories as CategoriesStore,
  moved,
  nameTaken,
} from '../../budget/categories';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';
import { liveLoad } from '../../core/live';
import { ScreenShapes } from '../../core/screen-shapes';
import { FieldError } from '../../ui/field-error';
import { LoadError } from '../../ui/load-error';
import { Sheet } from '../../ui/sheet';
import { CategoriesSkeleton } from './categories-skeleton';

type Panel =
  { kind: 'add' } | { kind: 'edit'; item: CategoryItem } | { kind: 'delete'; item: CategoryItem };

/** How long typing must pause (ms) before a name already used is pointed out. */
const typingPause = 400;

/**
 * The household's categories: add, rename, reorder, delete. A category is
 * shared by every month, so each change that touches the past says so first.
 */
@Component({
  selector: 'sq-categories',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    TranslatePipe,
    Sheet,
    FieldError,
    CategoriesSkeleton,
    LoadError,
  ],
  template: `
    <nav class="topbar">
      <a [routerLink]="backLink()" class="back">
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
        {{ (from() ? 'categories.backToMonth' : 'settings.title') | t }}
      </a>
    </nav>
    <h1>{{ 'categories.title' | t }}</h1>
    <p class="muted">{{ 'categories.blurb' | t }}</p>
    <p class="banner warn past" role="note">{{ 'categories.pastNotice' | t }}</p>

    @if (failed(); as error) {
      <sq-load-error [error]="error" (retry)="load()" />
    } @else if (items(); as items) {
      @if (items.length) {
        <ul class="card rows list appear" data-testid="categories">
          @for (
            item of items;
            track item.id;
            let i = $index;
            let first = $first;
            let last = $last
          ) {
            <li [attr.data-category]="item.name">
              <span class="text">
                <b>{{ item.name }}</b>
                <small class="muted">{{ linesText(item.usage.lines) }}</small>
              </span>
              <button
                type="button"
                class="icon"
                [disabled]="first || busy()"
                [attr.aria-label]="'categories.up' | t: { name: item.name }"
                (click)="move(i, -1)"
              >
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
                  <path d="M6 15l6-6 6 6" />
                </svg>
              </button>
              <button
                type="button"
                class="icon"
                [disabled]="last || busy()"
                [attr.aria-label]="'categories.down' | t: { name: item.name }"
                (click)="move(i, 1)"
              >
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
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
              <button
                type="button"
                class="edit"
                [attr.aria-label]="'categories.edit' | t: { name: item.name }"
                (click)="open({ kind: 'edit', item })"
              >
                {{ 'profile.edit' | t }}
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="muted">{{ 'categories.empty' | t }}</p>
      }
      @if (listError(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
      <button class="btn secondary" type="button" (click)="open({ kind: 'add' })">
        {{ 'categories.add' | t }}
      </button>
      <p class="hint">{{ 'categories.otherNote' | t }}</p>
    } @else {
      <sq-categories-skeleton />
    }

    @if (panel(); as panel) {
      @switch (panel.kind) {
        @case ('add') {
          <sq-sheet [heading]="'categories.addTitle' | t" (closed)="close()">
            <form [formGroup]="form" (ngSubmit)="add()" novalidate>
              <label for="category-name">{{ 'categories.name' | t }}</label>
              <input id="category-name" formControlName="name" maxlength="60" autocomplete="off" />
              <sq-field-error [control]="form.controls.name" [submitted]="submitted() || taken()" />
              <p class="hint">{{ 'categories.nameHint' | t }}</p>
              <p class="hint">{{ 'categories.addHint' | t }}</p>
              @if (error(); as error) {
                <p class="form-error" role="alert">{{ error | t }}</p>
              }
              <button class="btn primary" type="submit" [disabled]="busy()">
                {{ 'categories.addSubmit' | t }}
              </button>
            </form>
          </sq-sheet>
        }
        @case ('edit') {
          <sq-sheet
            [heading]="'categories.editTitle' | t: { name: panel.item.name }"
            (closed)="close()"
          >
            <form [formGroup]="form" (ngSubmit)="rename(panel.item)" novalidate>
              <label for="category-name">{{ 'categories.name' | t }}</label>
              <input id="category-name" formControlName="name" maxlength="60" autocomplete="off" />
              <sq-field-error [control]="form.controls.name" [submitted]="submitted() || taken()" />
              @if (panel.item.usage.months > 0) {
                <div class="banner warn" role="note" data-testid="rename-warning">
                  <b>{{ 'categories.pastWarning' | t }}</b>
                  {{
                    'categories.renameUsage'
                      | t
                        : {
                            months: panel.item.usage.months,
                            locked: panel.item.usage.lockedMonths,
                          }
                  }}
                </div>
              }
              @if (error(); as error) {
                <p class="form-error" role="alert">{{ error | t }}</p>
              }
              <button class="btn primary" type="submit" [disabled]="busy()">
                @if (panel.item.usage.months > 0) {
                  {{ 'categories.renameSubmit' | t: { months: panel.item.usage.months } }}
                } @else {
                  {{ 'categories.save' | t }}
                }
              </button>
            </form>
            <button
              class="btn link danger"
              type="button"
              (click)="open({ kind: 'delete', item: panel.item })"
            >
              {{ 'categories.delete' | t }}
            </button>
          </sq-sheet>
        }
        @case ('delete') {
          <sq-sheet
            [heading]="'categories.deleteTitle' | t: { name: panel.item.name }"
            (closed)="close()"
          >
            @if (panel.item.usage.lines > 0) {
              <fieldset class="targets">
                <legend>{{ 'categories.deleteWhere' | t }}</legend>
                <label class="target">
                  <input
                    type="radio"
                    name="target"
                    [checked]="target() === null"
                    (change)="target.set(null)"
                  />
                  {{ 'categories.deleteNone' | t }}
                </label>
                @for (other of others(); track other.id) {
                  <label class="target">
                    <input
                      type="radio"
                      name="target"
                      [checked]="target() === other.id"
                      (change)="target.set(other.id)"
                    />
                    {{ other.name }}
                  </label>
                }
              </fieldset>
              <div class="banner warn" role="note" data-testid="delete-warning">
                <b>{{ 'categories.pastWarning' | t }}</b>
                {{
                  'categories.deleteUsage'
                    | t
                      : {
                          lines: panel.item.usage.lines,
                          months: panel.item.usage.months,
                          locked: panel.item.usage.lockedMonths,
                        }
                }}
              </div>
            } @else {
              <p class="muted">{{ 'categories.deleteEmpty' | t }}</p>
            }
            @if (error(); as error) {
              <p class="form-error" role="alert">{{ error | t }}</p>
            }
            <button
              class="btn primary danger-fill"
              type="button"
              (click)="remove(panel.item)"
              [disabled]="busy()"
            >
              {{ deleteLabel(panel.item) }}
            </button>
            <button
              class="btn link"
              type="button"
              (click)="open({ kind: 'edit', item: panel.item })"
            >
              {{ 'categories.cancel' | t }}
            </button>
          </sq-sheet>
        }
      }
    }
  `,
  styles: `
    .past {
      margin: 12px 0 16px;
      font-weight: 400;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 2px;
      min-height: 60px;
      padding: 6px 8px 6px 16px;
    }
    .text {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .icon {
      width: 44px;
      height: 44px;
      flex: none;
      border: 0;
      background: none;
      color: var(--pen);
      cursor: pointer;
    }
    .icon:disabled {
      opacity: 0.3;
      cursor: default;
    }
    .edit {
      flex: none;
      min-height: 44px;
      padding: 0 8px;
      border: 0;
      background: none;
      color: var(--pen);
      font: 600 15px var(--font-text);
      cursor: pointer;
    }
    .banner.warn {
      margin-top: 14px;
      font-weight: 400;
    }
    .targets {
      border: 0;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .targets legend {
      font-weight: 600;
      margin-bottom: 6px;
    }
    .target {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0;
      min-height: 46px;
      padding: 0 12px;
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      font-weight: 400;
      font-size: 16px;
    }
    .target input {
      width: 20px;
      min-height: 20px;
      height: 20px;
      accent-color: var(--pen);
    }
    .danger {
      color: var(--danger);
    }
    .danger-fill,
    .danger-fill:hover {
      background: var(--danger);
    }
  `,
})
export class CategoriesPage {
  private readonly store = inject(CategoriesStore);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);
  private readonly shapes = inject(ScreenShapes);

  /** The month the user came from (query parameter), to go back to it. */
  readonly from = input<string>();
  protected readonly backLink = computed(() =>
    this.from() ? ['/month', this.from()] : ['/household'],
  );

  protected readonly items = signal<CategoryItem[] | null>(null);
  protected readonly panel = signal<Panel | null>(null);
  protected readonly target = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  /** Why the categories could not be loaded, when none shows yet. */
  protected readonly failed = signal<MessageKey | null>(null);
  protected readonly listError = signal<MessageKey | null>(null);
  protected readonly submitted = signal(false);
  /** The name typed is another category's: said without waiting for the form to be sent. */
  protected readonly taken = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      '',
      [
        Validators.required,
        Validators.pattern(/\S/),
        Validators.maxLength(60),
        (control: AbstractControl<string>) => this.checkName(control),
      ],
    ],
  });

  /** The categories the lines of the one being deleted can move to. */
  protected readonly others = computed(() => {
    const panel = this.panel();
    return panel?.kind === 'delete'
      ? (this.items() ?? []).filter((c) => c.id !== panel.item.id)
      : [];
  });

  private loads = 0;

  constructor() {
    void this.load();
    // Once typing pauses: "Vie" may be on its way to "Vie de famille".
    const name = this.form.controls.name;
    name.valueChanges
      .pipe(
        tap(() => this.taken.set(false)),
        debounceTime(typingPause),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.taken.set(name.hasError('categoryTaken')));
  }

  protected readonly load = liveLoad(() => this.loadLatest());

  private async loadLatest(): Promise<void> {
    const load = ++this.loads;
    this.failed.set(null);
    try {
      const items = await this.store.list();
      if (load === this.loads) {
        this.items.set(items);
        this.shapes.set('categories', { count: items.length });
      }
    } catch (error) {
      if (load === this.loads) {
        (this.items() ? this.listError : this.failed).set(errorMessage(error));
      }
    }
  }

  protected linesText(count: number): string {
    if (count === 0) return this.i18n.t('categories.linesNone');
    if (count === 1) return this.i18n.t('categories.linesOne');
    return this.i18n.t('categories.linesMany', { count });
  }

  protected deleteLabel(item: CategoryItem): string {
    const lines = item.usage.lines;
    if (lines === 0) return this.i18n.t('categories.delete');
    if (lines === 1) return this.i18n.t('categories.deleteMoveOne');
    return this.i18n.t('categories.deleteMoveMany', { count: lines });
  }

  protected open(panel: Panel): void {
    this.error.set(null);
    this.submitted.set(false);
    this.target.set(null);
    // First: the name is compared with those of the other categories.
    this.panel.set(panel);
    if (panel.kind !== 'delete') {
      this.form.reset({ name: panel.kind === 'edit' ? panel.item.name : '' });
    }
  }

  protected close(): void {
    this.panel.set(null);
  }

  protected async move(index: number, delta: -1 | 1): Promise<void> {
    const items = this.items() ?? [];
    const ids = moved(
      items.map((c) => c.id),
      index,
      delta,
    );
    const byId = new Map(items.map((c) => [c.id, c]));
    this.items.set(ids.map((id) => byId.get(id)!));
    await this.run(() => this.store.reorder(ids), this.listError);
  }

  protected async add(): Promise<void> {
    const name = this.validName();
    if (name === null) return;
    const household = this.households.current();
    const items = this.items() ?? [];
    const position = items.reduce((max, c) => Math.max(max, c.position), -1) + 1;
    if (await this.run(() => this.store.add(household!.id, name, position), this.error)) {
      this.close();
    }
  }

  protected async rename(item: CategoryItem): Promise<void> {
    const name = this.validName();
    if (name === null) return;
    if (name === item.name) {
      this.close();
      return;
    }
    if (await this.run(() => this.store.rename(item.id, name), this.error)) {
      this.close();
    }
  }

  protected async remove(item: CategoryItem): Promise<void> {
    const target = item.usage.lines > 0 ? this.target() : null;
    if (await this.run(() => this.store.remove(item.id, target), this.error)) {
      this.close();
    }
  }

  private checkName(control: AbstractControl<string>): { categoryTaken: true } | null {
    // Also called as the form is created, before there is a panel.
    const panel = this.panel?.();
    const renamed = panel?.kind === 'edit' ? panel.item.id : null;
    return panel && nameTaken(control.value, this.items() ?? [], renamed)
      ? { categoryTaken: true }
      : null;
  }

  private validName(): string | null {
    this.submitted.set(true);
    const name = this.form.getRawValue().name.trim();
    return this.form.invalid || !name ? null : name;
  }

  /** Runs a change, then reloads the list; reports a failure in `error`. */
  private async run(
    change: () => Promise<void>,
    error: ReturnType<typeof signal<MessageKey | null>>,
  ): Promise<boolean> {
    this.busy.set(true);
    error.set(null);
    try {
      await change();
      return true;
    } catch (e) {
      error.set(errorMessage(e));
      return false;
    } finally {
      this.busy.set(false);
      await this.load();
    }
  }
}
