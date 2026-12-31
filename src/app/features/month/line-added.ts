import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/i18n';
import { MoneyPipe } from '../../ui/money.pipe';

/**
 * Says at the foot of the screen that a line was added, and what is left to
 * pay: the split's banner may be far above. Its frame is always there, so that
 * screen readers announce what appears in it.
 */
@Component({
  selector: 'sq-line-added',
  imports: [RouterLink, TranslatePipe, MoneyPipe],
  template: `
    <div class="added" [class.above]="above()" role="status">
      @if (shown()) {
        <div class="message" data-testid="line-added">
          <span>
            {{ 'month.lineAdded' | t }}
            @if (left(); as left) {
              <b>{{ 'entry.due' | t: { amount: (left | money: 'eur') } }}</b>
            }
          </span>
          @if (left()) {
            <a [routerLink]="['/month', month(), 'split']">{{ 'month.see' | t }}</a>
          }
        </div>
      }
    </div>
  `,
  styles: `
    /* What a new line changes, said where it was added: the month's top may be far. */
    .added {
      position: fixed;
      left: 0;
      right: 0;
      bottom: calc(16px + env(safe-area-inset-bottom));
      z-index: 11;
      padding: 0 20px;
      pointer-events: none;
    }
    .added.above {
      bottom: calc(82px + env(safe-area-inset-bottom));
    }
    .message {
      display: flex;
      align-items: center;
      gap: 12px;
      max-width: 520px;
      min-height: 56px;
      margin: 0 auto;
      padding: 6px 6px 6px 16px;
      border-radius: 14px;
      background: var(--ink);
      color: var(--paper);
      font-size: 14px;
      line-height: 1.4;
      pointer-events: auto;
    }
    .message span {
      flex: 1;
    }
    .message b {
      display: block;
    }
    .message a {
      display: flex;
      align-items: center;
      min-height: 44px;
      padding: 0 14px;
      color: #a9d9ba;
      font-weight: 700;
      text-decoration: none;
    }
  `,
})
export class LineAdded {
  /** The month's key, "2026-12". */
  readonly month = input.required<string>();
  readonly shown = input.required<boolean>();
  /** Cents left to pay by both members. */
  readonly left = input.required<number>();
  /** Above the button fixed at the foot of a month in preparation. */
  readonly above = input(false);
}
