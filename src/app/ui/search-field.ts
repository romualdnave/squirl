import { Component, ElementRef, input, model, viewChild } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';

/** A search field with its magnifier and, once filled, a button to clear it. */
@Component({
  selector: 'sq-search-field',
  imports: [TranslatePipe],
  template: `
    <svg
      class="magnifier"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </svg>
    <input
      #field
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      [attr.aria-label]="label()"
      [placeholder]="placeholder()"
      [value]="value()"
      (input)="value.set(field.value)"
      (keydown.enter)="field.blur()"
    />
    @if (value()) {
      <button type="button" [attr.aria-label]="'search.clear' | t" (click)="clear()">
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      position: relative;
    }
    .magnifier {
      position: absolute;
      left: 14px;
      top: 14px;
      color: var(--muted);
      pointer-events: none;
    }
    input {
      appearance: none;
      height: 48px;
      padding: 0 48px 0 44px;
    }
    input::placeholder {
      color: var(--muted);
      opacity: 1;
    }
    input::-webkit-search-cancel-button {
      display: none;
    }
    button {
      position: absolute;
      right: 2px;
      top: 2px;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      background: none;
      color: var(--muted);
      cursor: pointer;
    }
  `,
})
export class SearchField {
  readonly value = model('');
  /** What the field searches, for screen readers. */
  readonly label = input.required<string>();
  readonly placeholder = input('');

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  protected clear(): void {
    this.value.set('');
    this.field().nativeElement.focus();
  }
}
