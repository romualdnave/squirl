import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18n, Lang, TranslatePipe } from '../core/i18n/i18n';

/**
 * The language choice of the screens shown outside a session: a button that
 * opens the two languages upward, each named in its own language. The choice
 * is kept on the device; once signed in, it is set in Profile.
 */
@Component({
  selector: 'sq-lang-menu',
  imports: [TranslatePipe],
  host: {
    '(document:click)': 'outside($event)',
    '(keydown.escape)': 'close(true)',
  },
  template: `
    @if (open()) {
      <div id="lang-menu" class="menu" role="group" [attr.aria-label]="'app.language' | t">
        @for (option of options; track option.lang) {
          <button
            type="button"
            [attr.lang]="option.lang"
            [attr.aria-pressed]="i18n.lang() === option.lang"
            (click)="choose(option.lang)"
          >
            <span>{{ option.name }}</span>
            @if (i18n.lang() === option.lang) {
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" class="check">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            }
          </button>
        }
      </div>
    }
    <button
      #toggle
      type="button"
      class="toggle"
      aria-controls="lang-menu"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'app.languageButton' | t: { name: current() }"
      (click)="open.set(!open())"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" class="globe">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18" />
        <path
          d="M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9s1.2-6.4 3.7-9z"
        />
      </svg>
      <span>{{ current() }}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" class="chevron">
        <path [attr.d]="open() ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
      </svg>
    </button>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
    }
    svg {
      fill: none;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 12px;
      border: 1px solid var(--line-strong);
      border-radius: 99px;
      background: var(--card);
      color: var(--ink);
      font: 600 15px var(--font-text);
      cursor: pointer;
    }
    .globe {
      stroke: var(--muted);
      stroke-width: 1.8;
    }
    .chevron {
      stroke: var(--muted);
      stroke-width: 2;
    }
    .menu {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 184px;
      padding: 6px;
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 14px;
      box-shadow: 0 6px 20px rgb(30 28 24 / 10%);
    }
    .menu button {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 44px;
      padding: 0 12px;
      border: 0;
      border-radius: 10px;
      background: none;
      color: var(--ink);
      font: 500 16px var(--font-text);
      text-align: left;
      cursor: pointer;
    }
    .menu button[aria-pressed='true'] {
      background: var(--paper);
      font-weight: 700;
    }
    .check {
      stroke: var(--pen);
      stroke-width: 2.4;
    }
  `,
})
export class LangMenu {
  protected readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');

  protected readonly options: { lang: Lang; name: string }[] = [
    { lang: 'fr', name: 'Français' },
    { lang: 'en', name: 'English' },
  ];
  protected readonly open = signal(false);
  protected readonly current = computed(
    () => this.options.find((option) => option.lang === this.i18n.lang())!.name,
  );

  protected choose(lang: Lang): void {
    if (lang !== this.i18n.lang()) {
      this.i18n.choose(lang);
    }
    this.close(true);
  }

  /** Closes the menu, and gives the focus back to the button if asked. */
  protected close(refocus: boolean): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    if (refocus) {
      this.toggle().nativeElement.focus();
    }
  }

  protected outside(event: Event): void {
    if (!this.host.nativeElement.contains(event.target as Node)) {
      this.close(false);
    }
  }
}
