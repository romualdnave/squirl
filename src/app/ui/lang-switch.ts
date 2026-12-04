import { Component, inject } from '@angular/core';
import { Auth } from '../core/auth';
import { I18n, Lang, TranslatePipe } from '../core/i18n/i18n';

/**
 * French or English, each named in its own language. The choice is kept on
 * the device and, once signed in, in the account so emails follow it.
 */
@Component({
  selector: 'sq-lang-switch',
  imports: [TranslatePipe],
  template: `
    <div class="langs" role="group" [attr.aria-label]="'app.language' | t">
      @for (option of options; track option.lang) {
        <button
          type="button"
          [attr.lang]="option.lang"
          [attr.aria-pressed]="i18n.lang() === option.lang"
          (click)="choose(option.lang)"
        >
          {{ option.name }}
        </button>
      }
    </div>
  `,
  styles: `
    .langs {
      display: inline-flex;
      gap: 4px;
    }
    button {
      border: 1px solid transparent;
      border-radius: 99px;
      background: none;
      color: inherit;
      font: inherit;
      padding: 4px 10px;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      border-color: var(--line);
      background: var(--card);
      color: var(--ink);
      font-weight: 600;
    }
  `,
})
export class LangSwitch {
  protected readonly i18n = inject(I18n);
  private readonly auth = inject(Auth);

  protected readonly options: { lang: Lang; name: string }[] = [
    { lang: 'fr', name: 'Français' },
    { lang: 'en', name: 'English' },
  ];

  protected choose(lang: Lang): void {
    if (lang === this.i18n.lang()) {
      return;
    }
    this.i18n.choose(lang);
    if (this.auth.user()) {
      void this.auth.updateMetadata({ locale: lang }).catch(() => undefined);
    }
  }
}
