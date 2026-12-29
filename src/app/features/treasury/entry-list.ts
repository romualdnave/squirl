import { Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Move, TreasuryEntry } from '../../budget/treasury';
import { MoneyPipe } from '../../ui/money.pipe';
import { EntryTexts } from './entry-texts';

/** Entries of the treasury: a carry-over opens its month, a move can be edited. */
@Component({
  selector: 'sq-entry-list',
  imports: [RouterLink, MoneyPipe],
  template: `
    <ul class="card rows appear" [class.joined]="joined()" data-testid="treasury-history">
      @for (entry of entries(); track $index) {
        <li>
          @switch (entry.kind) {
            @case ('carry') {
              <a class="entry" [routerLink]="['/month', entry.monthKey]">
                <span class="what">
                  {{ texts.title(entry) }}
                  <small>{{ texts.details(entry) }}</small>
                </span>
                <b [class.good]="entry.amount > 0" [class.bad]="entry.amount < 0">{{
                  entry.amount | money: 'signed'
                }}</b>
              </a>
            }
            @case ('move') {
              <button
                type="button"
                class="entry"
                [disabled]="lockedKeys().includes(entry.date.slice(0, 7))"
                (click)="edit.emit(entry.move)"
              >
                <span class="what">
                  {{ texts.title(entry) }}
                  <small>{{ texts.details(entry) }}</small>
                </span>
                <b [class.good]="entry.amount > 0" [class.bad]="entry.amount < 0">{{
                  entry.amount | money: 'signed'
                }}</b>
              </button>
            }
            @case ('opening') {
              <div class="entry">
                <span class="what">
                  {{ texts.title(entry) }}
                  @if (entry.date) {
                    <small>{{ texts.details(entry) }}</small>
                  }
                </span>
                <b>{{ entry.amount | money: 'eur' }}</b>
              </div>
            }
          }
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: block;
    }
    /* A card follows, stuck to this one. */
    .joined {
      border-bottom-color: var(--line-soft);
      border-bottom-left-radius: 0;
      border-bottom-right-radius: 0;
    }
    .entry {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }
    div.entry,
    button.entry:disabled {
      cursor: default;
    }
    .what {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .what small {
      display: block;
      color: var(--muted);
      font-size: 13px;
    }
    .entry b {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .good {
      color: var(--pen-dark);
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class EntryList {
  protected readonly texts = inject(EntryTexts);

  readonly entries = input.required<readonly TreasuryEntry[]>();
  /** Months that are locked ("2026-11"): their moves can no longer be edited. */
  readonly lockedKeys = input<string[]>([]);
  readonly joined = input(false);
  readonly edit = output<Move>();
}
