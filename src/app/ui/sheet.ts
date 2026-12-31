import { Component, HostListener, OnDestroy, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../core/i18n/i18n';
import { selectOpen } from './select';

/** How far down, in pixels, a released sheet closes. */
export const CLOSE_DISTANCE = 96;
/** How fast down, in pixels per millisecond, a flicked sheet closes. */
const CLOSE_SPEED = 0.5;
/** How long the sheet takes to slide out or back, in milliseconds. */
const SLIDE = 180;

/**
 * Whether the on-screen keyboard covers part of the page. The visible part can
 * then be moved to reach the foot of a sheet.
 */
function keyboardOpen(): boolean {
  const visible = window.visualViewport;
  return !!visible && visible.height + 1 < window.innerHeight;
}

/**
 * A bottom sheet over the page, closed by its button, the backdrop, Escape,
 * or a swipe down. The page behind stays still: `styles.css` stops it scrolling
 * while a sheet is open, and the touches that iOS would still pass on to it
 * are held here.
 */
@Component({
  selector: 'sq-sheet',
  imports: [TranslatePipe],
  template: `
    <div
      class="scrim"
      (pointerdown)="onScrimDown()"
      (click)="onScrimClick()"
      [style.opacity]="scrimOpacity()"
    ></div>
    <section
      class="sheet"
      [class.flush]="flush()"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="heading()"
      [class.dragging]="dragging()"
      [style.transform]="offset() ? 'translateY(' + offset() + 'px)' : null"
      (touchstart)="onTouchStart($event)"
      (touchmove)="onTouchMove($event)"
      (touchend)="onTouchEnd()"
      (touchcancel)="onTouchEnd()"
    >
      <div class="grab"></div>
      <header>
        <div>
          <ng-content select="[sheet-before]" />
          <h2>{{ heading() }}</h2>
          <ng-content select="[sheet-tag]" />
        </div>
        <button
          type="button"
          class="close"
          (click)="closed.emit()"
          [attr.aria-label]="'app.close' | t"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
          >
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>
      <div class="body"><ng-content /></div>
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 20;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
    }
    .scrim {
      position: absolute;
      inset: 0;
      background: rgb(30 28 24 / 0.38);
      transition: opacity 180ms ease-out;
      touch-action: none;
    }
    .sheet {
      position: relative;
      width: 100%;
      max-width: 560px;
      max-height: 92dvh;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      background: var(--paper);
      border-radius: 24px 24px 0 0;
      padding: 8px 20px calc(20px + env(safe-area-inset-bottom));
      transition: transform 180ms ease-out;
    }
    /* The content has its own foot, down to the edge of the screen. */
    .sheet.flush {
      padding-bottom: 0;
    }
    .sheet.flush .body {
      scroll-padding-bottom: 176px;
    }
    .sheet.dragging {
      transition: none;
    }
    .grab {
      width: 40px;
      height: 4px;
      border-radius: 4px;
      background: var(--line-strong);
      margin: 4px auto 12px;
    }
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    h2 {
      font-size: 26px;
      margin: 0 0 6px;
    }
    .close {
      flex: none;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      border: 0;
      background: var(--line-soft);
      color: var(--ink);
      display: grid;
      place-items: center;
      cursor: pointer;
    }
    .body {
      overflow-y: auto;
      overscroll-behavior: contain;
      margin: 0 -20px;
      padding: 0 20px;
    }
  `,
})
export class Sheet implements OnDestroy {
  readonly heading = input.required<string>();
  /** Leaves no margin under the content, which ends with a foot of its own. */
  readonly flush = input(false);
  readonly closed = output<void>();

  /** How far the sheet is pulled down, in pixels. */
  protected readonly offset = signal(0);
  protected readonly dragging = signal(false);
  protected readonly scrimOpacity = () => {
    const sheet = this.height || 1;
    return this.offset() ? String(Math.max(0, 1 - this.offset() / sheet)) : null;
  };

  /** The touch being followed: where and when it started, and whether it can scroll the content. */
  private touch: { id: number; y: number; at: number; lastAt: number; scrolls: boolean } | null =
    null;
  private height = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected onTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1 || this.timer) {
      this.touch = null;
      return;
    }
    const target = event.target as Element;
    // An open list scrolls on its own, over the sheet.
    if (target.closest('option')) {
      this.touch = null;
      return;
    }
    // A scrolled content scrolls back to its top before the sheet moves.
    const scrollers = [target.closest('textarea'), target.closest('.body')];
    if (scrollers.some((element) => element && element.scrollTop > 0)) {
      this.touch = null;
      return;
    }
    const sheet = event.currentTarget as HTMLElement;
    this.height = sheet.offsetHeight;
    const point = event.touches[0];
    const now = event.timeStamp;
    const scrolls = scrollers.some(
      (element) => !!element && element.scrollHeight > element.clientHeight,
    );
    this.touch = { id: point.identifier, y: point.clientY, at: now, lastAt: now, scrolls };
  }

  protected onTouchMove(event: TouchEvent): void {
    const touch = this.touch;
    const point = touch && Array.from(event.touches).find((t) => t.identifier === touch.id);
    if (!touch || !point) {
      return;
    }
    const distance = point.clientY - touch.y;
    if (!this.dragging()) {
      if (distance <= 0) {
        if (touch.scrolls) {
          // Moving up: the content scrolls, the sheet stays.
          this.touch = distance < 0 ? null : touch;
        } else if (!keyboardOpen()) {
          // Nothing to scroll here: the page behind must not take the move.
          event.preventDefault();
        }
        return;
      }
      this.dragging.set(true);
    }
    event.preventDefault();
    touch.lastAt = event.timeStamp;
    this.offset.set(Math.max(0, distance));
  }

  protected onTouchEnd(): void {
    const touch = this.touch;
    this.touch = null;
    if (!touch || !this.dragging()) {
      return;
    }
    this.dragging.set(false);
    const distance = this.offset();
    const speed = distance / Math.max(1, touch.lastAt - touch.at);
    if (distance >= CLOSE_DISTANCE || (distance > 16 && speed >= CLOSE_SPEED)) {
      // Slides out, then closes like the close button.
      this.offset.set(Math.max(this.height, distance));
      this.timer = setTimeout(() => this.closed.emit(), SLIDE);
    } else {
      this.offset.set(0);
    }
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
  }

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    // With a list open, Escape closes the list only.
    if (!selectOpen()) {
      this.closed.emit();
    }
  }

  /** Whether the touch on the backdrop is the one that closes an open list. */
  private closesList = false;

  protected onScrimDown(): void {
    this.closesList = selectOpen();
  }

  protected onScrimClick(): void {
    if (!this.closesList) {
      this.closed.emit();
    }
    this.closesList = false;
  }
}
