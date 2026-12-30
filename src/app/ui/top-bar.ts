import {
  DOCUMENT,
  DestroyRef,
  Directive,
  ElementRef,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/** How far the page scrolls while the bar slims down, in pixels: what it loses in height. */
const SHRINK = 28;
/** Smaller moves do not tell which way the page goes. */
const JITTER = 4;

/**
 * Keeps the header of the inner screens within reach on a long page. It slims
 * down as the page leaves its top, hides while going down, and comes back as
 * soon as the page goes up. Sets `--shrink` (0 to 1) and the class `away`; the
 * looks are in app.css.
 *
 * With the way back at hand from anywhere, a new screen opens at its top. The
 * browser's own back and forward keep the position it restores.
 */
@Directive({ selector: '[sqTopBar]' })
export class TopBar {
  /** Whether the header is this bar; it stays an ordinary one otherwise. */
  readonly active = input.required<boolean>({ alias: 'sqTopBar' });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly window = this.document.defaultView!;
  private last = 0;

  constructor() {
    const scrolled = () => this.follow();
    this.window.addEventListener('scroll', scrolled, { passive: true });

    let path: string | null = null;
    let restored = false;
    const navigation = inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        restored = event.navigationTrigger === 'popstate';
      } else if (event instanceof NavigationEnd) {
        const next = event.urlAfterRedirects.split(/[?#]/)[0];
        if (path !== null && next !== path) {
          if (!restored) {
            this.window.scrollTo(0, 0);
          }
          this.reset();
        }
        path = next;
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.window.removeEventListener('scroll', scrolled);
      navigation.unsubscribe();
    });
    effect(() => {
      this.active();
      untracked(() => this.reset());
    });
  }

  /** The position, without the bounce past either end of the page on iOS. */
  private position(): number {
    const end = this.document.documentElement.scrollHeight - this.window.innerHeight;
    return Math.max(0, Math.min(this.window.scrollY, end));
  }

  private reset(): void {
    this.last = this.position();
    this.show(this.last, false);
  }

  private follow(): void {
    const y = this.position();
    if (y <= SHRINK) {
      this.last = y;
      this.show(y, false);
    } else if (Math.abs(y - this.last) >= JITTER) {
      this.show(y, y > this.last);
      this.last = y;
    }
  }

  private show(y: number, away: boolean): void {
    const active = this.active();
    this.element.classList.toggle('away', active && away);
    this.element.style.setProperty('--shrink', active ? `${Math.min(1, y / SHRINK)}` : '0');
  }
}
