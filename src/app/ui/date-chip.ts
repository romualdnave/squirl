import { Component, computed, inject, model } from '@angular/core';
import { today } from '../budget/budget';
import { I18n, TranslatePipe } from '../core/i18n/i18n';
import { dayMonth } from './dates';

/** The date of a payment as a small button, "29 déc.": a touch opens the browser's calendar. */
@Component({
  selector: 'sq-date-chip',
  imports: [TranslatePipe],
  template: `
    <label class="date-chip" [class.other]="value() !== today()">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </svg>
      <span data-testid="payment-date">{{ label() }}</span>
      <input
        #date
        type="date"
        [value]="value()"
        (input)="value.set(date.value || today())"
        [attr.aria-label]="'payment.date' | t"
        (click)="openPicker(date)"
      />
    </label>
  `,
  styles: `
    :host {
      display: block;
    }
    .date-chip {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: var(--chip-height, 44px);
      margin: 0;
      padding: 6px 11px;
      border: 1px solid var(--line-strong);
      border-radius: 12px;
      background: var(--card);
      font-size: 15px;
      white-space: nowrap;
    }
    .date-chip.other {
      border-color: var(--pen);
      background: var(--pen-soft);
      color: var(--pen-dark);
    }
    .date-chip:focus-within {
      outline: 2px solid var(--pen);
      outline-offset: 1px;
    }
    /* The browser's own date field covers the chip, unseen: a touch opens its picker. */
    .date-chip input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      min-height: 0;
      padding: 0;
      opacity: 0;
      cursor: pointer;
    }
  `,
})
export class DateChip {
  private readonly i18n = inject(I18n);

  /** "2026-12-29"; a cleared field means today. */
  readonly value = model.required<string>();
  protected readonly today = today;
  protected readonly label = computed(() => dayMonth(this.value(), this.i18n.locale()));

  /** On a computer, a click on a date field only opens its picker on the icon, hidden here. */
  protected openPicker(field: HTMLInputElement): void {
    try {
      field.showPicker?.();
    } catch {
      // The field stays usable from the keyboard.
    }
  }
}
