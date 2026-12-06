import { ElementRef, Injector, afterNextRender, effect, inject, untracked } from '@angular/core';

/** How long a target stays highlighted, in milliseconds. */
export const SPOTLIGHT = 2000;

/** Scrolls the element to the middle of the screen and highlights it a moment. */
export function spotlight(element: Element | null): boolean {
  if (!element) {
    return false;
  }
  element.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  element.classList.add('spotlight');
  setTimeout(() => element.classList.remove('spotlight'), SPOTLIGHT);
  return true;
}

/**
 * Highlights what a notification is about, once the screen shows it: `target`
 * gives the selector of the element named in the address (or null), once the
 * screen's data is there. Each target is shown once, not again when the data
 * reloads. To call in a component's injection context.
 */
export function spotlightTarget(target: () => string | null | undefined): void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const injector = inject(Injector);
  let shown: string | null = null;
  effect(() => {
    const selector = target();
    if (!selector || selector === shown) {
      return;
    }
    shown = selector;
    untracked(() =>
      afterNextRender(() => spotlight(host.nativeElement.querySelector(selector)), { injector }),
    );
  });
}
