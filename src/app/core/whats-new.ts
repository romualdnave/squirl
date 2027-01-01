import { Injectable, computed, inject } from '@angular/core';
import { Auth } from './auth';
import { isUnread, latestRelease, releases } from './changelog';

/** How long the list of notifications announces a release. */
const announcedDays = 90;

/** Which patch notes the signed-in account has read, kept in its metadata. */
@Injectable({ providedIn: 'root' })
export class WhatsNew {
  private readonly auth = inject(Auth);

  /** The last release read, or null if none. */
  readonly lastSeen = computed(() => this.release('lastSeenRelease'));

  /** A release not read yet. */
  readonly unread = computed(() => !!this.auth.user() && isUnread(latestRelease, this.lastSeen()));

  /**
   * The latest release, as the list of notifications announces it: for 90 days,
   * like the rest of the list, and not to an account created since.
   */
  readonly announced = computed(() => {
    const [latest] = releases;
    const age = Date.now() - new Date(`${latest.date}T12:00:00`).getTime();
    return !!this.auth.user() &&
      isUnread(latest.version, this.release('joinedRelease')) &&
      age < announcedDays * 86_400_000
      ? latest
      : null;
  });

  /**
   * A release the member was not told about yet. Seeing it in the list is
   * enough: its notes keep their "new" tag until they are opened.
   */
  readonly toAnnounce = computed(
    () =>
      !!this.announced() &&
      this.unread() &&
      isUnread(latestRelease, this.release('announcedRelease')),
  );

  async markAnnounced(): Promise<void> {
    if (this.toAnnounce()) {
      await this.auth.updateMetadata({ announcedRelease: latestRelease }).catch(() => undefined);
    }
  }

  private release(name: string): string | null {
    const value = this.auth.user()?.user_metadata?.[name];
    return typeof value === 'string' && value ? value : null;
  }

  async markRead(): Promise<void> {
    if (this.unread()) {
      await this.auth.updateMetadata({ lastSeenRelease: latestRelease }).catch(() => undefined);
    }
  }
}
