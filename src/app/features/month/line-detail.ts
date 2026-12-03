import { Component, computed, input, output } from '@angular/core';
import { LineView } from '../../budget/budget';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MoneyPipe } from '../../ui/money.pipe';
import { LineRow } from './line-row';

/** The body of a line's sheet: budget, paid, what is left, its sub-lines and comment. */
@Component({
  selector: 'sq-line-detail',
  imports: [TranslatePipe, MoneyPipe, LineRow],
  template: `
    <div class="stats">
      <div class="stat">
        <span class="eyebrow">{{ 'month.budget' | t }}</span>
        <b data-testid="line-budget">{{ view().budget | money }}</b>
      </div>
      <div class="stat">
        <span class="eyebrow">{{ 'month.paid' | t }}</span>
        <b data-testid="line-paid">{{ view().paid | money }}</b>
      </div>
      @if (view().delta < 0) {
        <div class="stat bad">
          <span class="eyebrow">{{ 'line.overrun' | t }}</span>
          <b>+{{ -view().delta | money }}</b>
        </div>
      } @else {
        <div class="stat good">
          <span class="eyebrow">{{ 'line.left' | t }}</span>
          <b data-testid="line-left">{{ view().delta | money }}</b>
        </div>
      }
    </div>
    @if (view().line.kind === 'envelope' && view().budget > 0) {
      <div class="bar"><i [style.width.%]="progress()"></i></div>
    }

    @if (view().line.comment) {
      <div class="comment">
        <span class="eyebrow">{{ 'line.comment' | t }}</span>
        <p>{{ view().line.comment }}</p>
      </div>
    }

    @if (view().children.length) {
      <p class="eyebrow section-label">{{ 'line.subLines' | t }}</p>
      <ul class="card rows">
        @for (child of view().children; track child.line.id) {
          <li><sq-line-row [view]="child" [sub]="true" (open)="openSub.emit(child)" /></li>
        }
      </ul>
    }

    @if (!locked()) {
      @if (!view().line.parentId) {
        <button class="btn link" type="button" (click)="addSub.emit()">
          + {{ 'line.addSubLine' | t }}
        </button>
      }
      <button class="btn secondary" type="button" (click)="edit.emit()">
        {{ (view().line.parentId ? 'line.editSubLine' : 'line.edit') | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-top: 8px;
    }
    .stat {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
    }
    .stat b {
      font-size: 18px;
      font-variant-numeric: tabular-nums;
    }
    .stat.good {
      background: var(--pen-soft);
      border-color: transparent;
      color: var(--pen-dark);
    }
    .stat.bad {
      background: var(--danger-soft);
      border-color: transparent;
      color: var(--danger);
    }
    .comment {
      margin-top: 14px;
      background: var(--warn-soft);
      border-radius: 14px;
      padding: 10px 14px;
    }
    .comment .eyebrow {
      color: var(--warn);
    }
    .comment p {
      margin: 2px 0 0;
    }
  `,
})
export class LineDetail {
  readonly view = input.required<LineView>();
  readonly locked = input(false);
  readonly edit = output<void>();
  readonly addSub = output<void>();
  readonly openSub = output<LineView>();

  protected readonly progress = computed(() => {
    const { budget, paid } = this.view();
    return budget > 0 ? Math.max(0, Math.min(100, (paid / budget) * 100)) : 0;
  });
}
