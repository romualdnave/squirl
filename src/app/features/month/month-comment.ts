import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Months } from '../../budget/months';
import { errorMessage } from '../../core/errors';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';

/** The month's comment, edited in place. */
@Component({
  selector: 'sq-month-comment',
  imports: [FormsModule, TranslatePipe],
  template: `
    @if (editing()) {
      <form class="comment" (ngSubmit)="save()">
        <label class="eyebrow" for="month-comment">{{ 'month.comment' | t }}</label>
        <textarea
          id="month-comment"
          name="comment"
          rows="3"
          maxlength="2000"
          [(ngModel)]="draft"
        ></textarea>
        @if (error(); as error) {
          <p class="form-error" role="alert">{{ error | t }}</p>
        }
        <div class="actions">
          <button class="btn link" type="button" (click)="editing.set(false)">
            {{ 'month.cancel' | t }}
          </button>
          <button class="btn primary" type="submit" [disabled]="busy()">
            {{ 'month.saveComment' | t }}
          </button>
        </div>
      </form>
    } @else if (comment()) {
      <section class="comment" data-testid="month-comment">
        <span class="eyebrow">{{ 'month.comment' | t }}</span>
        <p>{{ comment() }}</p>
        @if (!locked()) {
          <button class="btn link" type="button" (click)="edit()">
            {{ 'month.editComment' | t }}
          </button>
        }
      </section>
    } @else if (!locked()) {
      <button class="btn link" type="button" (click)="edit()">
        + {{ 'month.addComment' | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-top: 16px;
    }
    .comment {
      background: var(--warn-soft);
      border-radius: 14px;
      padding: 10px 14px;
    }
    .comment .eyebrow {
      color: var(--warn);
    }
    .comment p {
      margin: 2px 0 0;
      white-space: pre-line;
    }
    textarea {
      background: var(--card);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class MonthComment {
  private readonly months = inject(Months);

  readonly monthId = input.required<string>();
  readonly comment = input<string | null>(null);
  readonly locked = input(false);
  readonly changed = output<void>();

  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected draft = '';

  protected edit(): void {
    this.draft = this.comment() ?? '';
    this.error.set(null);
    this.editing.set(true);
  }

  async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.months.setComment(this.monthId(), this.draft.trim() || null);
      this.editing.set(false);
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
