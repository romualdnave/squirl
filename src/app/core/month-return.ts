import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** A month and the screens opened from it, which lead back to it. The bell's list too. */
const monthScreens = /^\/(month\/.+|categories|profile|notices|notifications|whats-new)$/;

/**
 * Where a month leads back: the "Tous les mois" list when the month was
 * opened from it, otherwise the household home.
 */
@Injectable({ providedIn: 'root' })
export class MonthReturn {
  /** The last screen opened before a month and the screens opened from it. */
  private readonly last = signal<string | null>(null);
  readonly fromList = computed(() => this.last() === '/months');

  constructor() {
    inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        const path = event.urlAfterRedirects.split(/[?#]/)[0];
        if (!monthScreens.test(path)) {
          this.last.set(path);
        }
      });
  }
}
