import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';

/** The router state of a screen opened by touching a notification of the list. */
export const fromNotice = { notice: true };

/** The profile and the screens it opens: they have no bell, and lead back their own way. */
const profileScreens = ['/profile', '/notifications', '/whats-new'];

/** Whether `path` is the screen `opened`, or one that leads back to it. */
function within(opened: string, path: string): boolean {
  return (
    path === opened ||
    path.startsWith(`${opened}/`) ||
    (path === '/categories' && /^\/(month\/[^/]+|household)$/.test(opened))
  );
}

/**
 * The way back around the list of notifications. The list leads back to the
 * screen its bell was touched on, and a screen opened from the list leads back
 * to the list. Going back and forth between them never makes a loop: the list
 * keeps its own way back until the member leaves what it opened.
 */
@Injectable({ providedIn: 'root' })
export class NoticesReturn {
  private readonly router = inject(Router);
  private readonly window = inject(DOCUMENT).defaultView;

  private readonly origin = signal<string | null>(null);
  /** Where the list leads back, or null when it was opened first. */
  readonly url = this.origin.asReadonly();

  /** The screen opened from the list, while on it or on those it leads to. */
  private readonly opened = signal<string | null>(null);
  /** Its settings or the patch notes, opened from the list rather than from the profile. */
  private readonly direct = signal(false);

  /** Whether the list was come back to, rather than opened from a bell. */
  readonly returning = signal(false);
  /** How far the list was scrolled when it was left. */
  scroll = 0;

  private last: string | null = null;

  constructor() {
    this.router.events
      .pipe(filter((event) => event instanceof NavigationStart || event instanceof NavigationEnd))
      .subscribe((event) => {
        if (event instanceof NavigationStart) {
          if (this.last === '/notices') {
            this.scroll = this.window?.scrollY ?? 0;
          }
        } else {
          this.follow(event.urlAfterRedirects);
        }
      });
  }

  /** Whether the screen at `path` leads back to the list. */
  leadsBack(path: string): boolean {
    return path === '/notifications' || path === '/whats-new'
      ? this.direct()
      : path === this.opened();
  }

  private follow(url: string): void {
    const path = url.split(/[?#]/)[0];
    const before = this.last;
    const previous = before?.split(/[?#]/)[0] ?? null;
    this.last = url;
    if (path === '/notices') {
      const back =
        previous !== null && (this.opened() !== null || profileScreens.includes(previous));
      if (previous !== null && previous !== path) {
        this.returning.set(back);
        if (!back) {
          this.origin.set(before);
        }
      }
      this.opened.set(null);
    } else if (profileScreens.includes(path)) {
      if (path !== '/profile') {
        this.direct.set(previous === '/notices');
      }
    } else if (this.router.currentNavigation()?.extras.state?.['notice']) {
      // The home has no way back.
      this.opened.set(path === '/home' ? null : path);
    } else if (this.opened() !== null && !within(this.opened()!, path)) {
      this.opened.set(null);
    }
  }
}
