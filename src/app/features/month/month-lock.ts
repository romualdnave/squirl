import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MonthData, Months } from '../../budget/months';
import { Auth } from '../../core/auth';
import { errorMessage } from '../../core/errors';
import { Households } from '../../core/households';
import { I18n, TranslatePipe } from '../../core/i18n/i18n';
import { MessageKey } from '../../core/i18n/messages';

/**
 * A closed month's banner: read-only, or unlocked until midnight. The household
 * creator unlocks it, with an optional reason, and locks it again. Every unlock
 * is listed.
 */
@Component({
  selector: 'sq-month-lock',
  imports: [FormsModule, TranslatePipe],
  template: `
    @if (data().locked) {
      <div class="banner warn" data-testid="locked">
        <p>{{ 'month.locked' | t }}</p>
        @if (isCreator() && !asking()) {
          <button class="btn link" type="button" (click)="asking.set(true)">
            {{ 'lock.unlock' | t }}
          </button>
        }
      </div>
      @if (asking()) {
        <form class="card ask" (ngSubmit)="unlock()">
          <label for="unlock-reason">{{ 'lock.reason' | t }}</label>
          <textarea
            id="unlock-reason"
            name="reason"
            rows="2"
            maxlength="500"
            [(ngModel)]="reason"
          ></textarea>
          <p class="hint">{{ 'lock.reasonHint' | t }}</p>
          @if (error(); as error) {
            <p class="form-error" role="alert">{{ error | t }}</p>
          }
          <div class="actions">
            <button class="btn link" type="button" (click)="asking.set(false)">
              {{ 'month.cancel' | t }}
            </button>
            <button class="btn primary" type="submit" [disabled]="busy()">
              {{ 'lock.confirmUnlock' | t }}
            </button>
          </div>
        </form>
      }
    } @else if (data().unlockedUntil) {
      <div class="banner open" data-testid="unlocked">
        <p>{{ 'lock.unlockedUntil' | t }}</p>
        @if (isCreator()) {
          <button class="btn link" type="button" (click)="relock()" [disabled]="busy()">
            {{ 'lock.relock' | t }}
          </button>
        }
      </div>
      @if (error(); as error) {
        <p class="form-error" role="alert">{{ error | t }}</p>
      }
    }

    @if (data().unlocks.length) {
      <details class="history" data-testid="unlocks">
        <summary>{{ 'lock.history' | t: { count: data().unlocks.length } }}</summary>
        <ul>
          @for (unlock of data().unlocks; track unlock.at) {
            <li>
              {{ 'lock.entry' | t: { name: nameOf(unlock.by), date: dateTime(unlock.at) } }}
              @if (unlock.reason) {
                <q>{{ unlock.reason }}</q>
              }
              @if (unlock.relockedAt) {
                <small>{{ 'lock.relockedAt' | t: { date: dateTime(unlock.relockedAt) } }}</small>
              }
            </li>
          }
        </ul>
      </details>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .banner p {
      margin: 0;
    }
    .banner .btn {
      width: auto;
      min-height: 0;
      margin: 0;
      flex: none;
    }
    .banner.open {
      background: var(--pen-soft);
      color: var(--pen-dark);
      border-radius: 14px;
      padding: 10px 14px;
      margin-bottom: 12px;
    }
    .ask {
      padding: 12px 16px;
      margin-bottom: 12px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .actions .btn {
      width: auto;
      padding-inline: 16px;
    }
    .history {
      font-size: 14px;
      color: var(--muted);
      margin-bottom: 12px;
    }
    .history summary {
      cursor: pointer;
    }
    .history ul {
      margin: 6px 0 0;
      padding-left: 18px;
    }
    .history q {
      font-style: italic;
      margin-left: 4px;
    }
    .history small {
      display: block;
    }
  `,
})
export class MonthLock {
  private readonly months = inject(Months);
  private readonly auth = inject(Auth);
  private readonly households = inject(Households);
  private readonly i18n = inject(I18n);

  readonly data = input.required<MonthData>();
  readonly changed = output<void>();

  protected readonly asking = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<MessageKey | null>(null);
  protected reason = '';

  protected readonly isCreator = computed(
    () => !!this.auth.user() && this.households.current()?.createdBy === this.auth.user()!.id,
  );
  private readonly dateTimeFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.i18n.locale(), {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
  );

  protected dateTime(value: string): string {
    return this.dateTimeFormat().format(new Date(value));
  }

  protected nameOf(userId: string | null): string {
    return (
      this.households.current()?.members.find((m) => m.userId === userId)?.displayName ??
      this.i18n.t('lock.someone')
    );
  }

  async unlock(): Promise<void> {
    await this.run(async () => {
      await this.months.unlock(this.data().id, this.reason.trim() || null);
      this.asking.set(false);
      this.reason = '';
    });
  }

  async relock(): Promise<void> {
    await this.run(() => this.months.relock(this.data().id));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
      this.changed.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
