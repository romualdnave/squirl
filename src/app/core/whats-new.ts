import { Injectable, computed, inject } from '@angular/core';
import { Auth } from './auth';
import { latestRelease, isUnread } from './changelog';

/** Which patch notes the signed-in account has read, kept in its metadata. */
@Injectable({ providedIn: 'root' })
export class WhatsNew {
  private readonly auth = inject(Auth);

  /** The last release read, or null if none. */
  readonly lastSeen = computed(() => {
    const value = this.auth.user()?.user_metadata?.['lastSeenRelease'];
    return typeof value === 'string' && value ? value : null;
  });

  /** A release not read yet. */
  readonly unread = computed(() => !!this.auth.user() && isUnread(latestRelease, this.lastSeen()));

  async markRead(): Promise<void> {
    if (this.unread()) {
      await this.auth.updateMetadata({ lastSeenRelease: latestRelease }).catch(() => undefined);
    }
  }
}
