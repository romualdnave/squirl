import { DOCUMENT, Injectable, Pipe, PipeTransform, computed, inject, signal } from '@angular/core';
import { MessageKey, Messages, en, fr } from './messages';

export type Lang = 'fr' | 'en';

const dictionaries: Record<Lang, Messages> = { fr, en };

/** Where the language chosen by hand is kept on the device. */
export const langStorageKey = 'squirl.lang';

/** French for any French-speaking browser and as the default, English otherwise. */
export function langFor(languages: readonly string[]): Lang {
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (base === 'fr' || base === 'en') {
      return base;
    }
  }
  return 'fr';
}

/** Replaces {name} placeholders with the given values. */
export function interpolate(text: string, params?: Record<string, string | number>): string {
  if (!params) {
    return text;
  }
  return text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    name in params ? String(params[name]) : whole,
  );
}

/** Whether French elides "de" before this word: "d’Alex", but "de Romuald". */
export function elidesBefore(word: string): boolean {
  return /^[aeiouyàâäéèêëîïôöùûüœæ]/i.test(word.trim());
}

/** French elision before the months that start with a vowel: "de octobre" → "d’octobre". */
export function elide(text: string): string {
  return text.replace(/\b([dD])e (avril|août|octobre)\b/g, '$1’$2');
}

@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly document = inject(DOCUMENT);

  /** The language chosen on this device, or else the browser's. */
  readonly lang = signal<Lang>(
    this.stored() ?? langFor(this.document.defaultView?.navigator.languages ?? ['fr']),
  );

  /** BCP 47 locale used to format numbers and dates. */
  readonly locale = computed(() => (this.lang() === 'fr' ? 'fr-FR' : 'en-GB'));

  constructor() {
    this.document.documentElement.lang = this.lang();
  }

  use(lang: Lang): void {
    this.lang.set(lang);
    this.document.documentElement.lang = lang;
  }

  /** A language chosen by hand: applied, and remembered on this device. */
  choose(lang: Lang): void {
    this.use(lang);
    try {
      this.document.defaultView?.localStorage.setItem(langStorageKey, lang);
    } catch {
      // Private browsing may refuse storage: the choice lasts until reload.
    }
  }

  private stored(): Lang | null {
    try {
      const value = this.document.defaultView?.localStorage.getItem(langStorageKey);
      return value === 'fr' || value === 'en' ? value : null;
    } catch {
      return null;
    }
  }

  t(key: MessageKey, params?: Record<string, string | number>): string {
    const text = interpolate(dictionaries[this.lang()][key], params);
    return this.lang() === 'fr' ? elide(text) : text;
  }
}

/** `{{ 'home.title' | t }}` — impure so it follows a change of language. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(key: MessageKey, params?: Record<string, string | number>): string {
    return this.i18n.t(key, params);
  }
}
