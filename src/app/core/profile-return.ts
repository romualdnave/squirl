import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** The profile and the screens opened from it, which lead back to it. */
const profileScreens = ['/profile', '/notifications', '/whats-new', '/categories'];

/**
 * Where the profile leads back to: the last screen opened before it, leaving
 * out the screens opened from the profile itself.
 */
@Injectable({ providedIn: 'root' })
export class ProfileReturn {
  private readonly last = signal<string | null>(null);
  /** The address of that screen, or null when the profile was opened first. */
  readonly url = this.last.asReadonly();

  constructor() {
    inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe((event) => {
        const url = event.urlAfterRedirects;
        if (!profileScreens.includes(url.split(/[?#]/)[0])) {
          this.last.set(url);
        }
      });
  }
}
