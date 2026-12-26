import { DOCUMENT, DestroyRef, Component, InjectionToken, inject, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { TranslatePipe } from '../core/i18n/i18n';

/** Reloads the page; replaced in tests. */
export const RELOAD = new InjectionToken<() => void>('reload', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

/**
 * Offers to switch to a new version once the service worker has downloaded
 * it. By itself, the service worker only looks for one when the network has been
 * quiet for a while after opening (5 to 30 seconds). This looks at once when the
 * app opens, and each time it comes back to the foreground.
 */
@Component({
  selector: 'sq-update-banner',
  imports: [TranslatePipe],
  template: `
    @if (ready()) {
      <div class="banner" role="status">
        <span>{{ 'app.updateReady' | t }}</span>
        <button class="btn primary" type="button" (click)="update()">
          {{ 'app.update' | t }}
        </button>
      </div>
    }
  `,
  styles: `
    .banner {
      position: fixed;
      left: 50%;
      bottom: calc(16px + env(safe-area-inset-bottom));
      transform: translateX(-50%);
      z-index: 30;
      width: min(520px, calc(100% - 32px));
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 12px 12px 16px;
      border-radius: 16px;
      background: var(--ink);
      color: var(--paper);
      box-shadow: 0 8px 24px rgb(30 28 24 / 0.25);
    }
    span {
      flex: 1;
    }
    /* Not the full-width button of a form: its own size, on the right. */
    .btn {
      flex: none;
      width: auto;
      min-height: 44px;
      margin-top: 0;
      padding: 0 18px;
      border-radius: 12px;
    }
  `,
})
export class UpdateBanner {
  private readonly updates = inject(SwUpdate);
  private readonly reload = inject(RELOAD);

  protected readonly ready = signal(false);

  constructor() {
    if (!this.updates.isEnabled) {
      return;
    }
    const subscription = this.updates.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY') {
        this.ready.set(true);
      }
    });
    // A broken cache cannot be repaired in place: start again from the network.
    const unrecoverable = this.updates.unrecoverable.subscribe(() => this.reload());

    const document = inject(DOCUMENT);
    const check = () => {
      if (document.visibilityState === 'visible') {
        this.updates.checkForUpdate().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', check);
    check();

    inject(DestroyRef).onDestroy(() => {
      subscription.unsubscribe();
      unrecoverable.unsubscribe();
      document.removeEventListener('visibilitychange', check);
    });
  }

  protected async update(): Promise<void> {
    await this.updates.activateUpdate().catch(() => false);
    this.reload();
  }
}
