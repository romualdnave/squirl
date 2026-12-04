// What each notification says, in the recipient's language (spec §12.1), and
// the payload the app's service worker shows (Angular's ngsw format).

export type Lang = 'fr' | 'en';

/** A notification taken from the outbox, as push_claim returns it. */
export interface Notification {
  id: number;
  type: string;
  /** "2027-01-01", or null. */
  month: string | null;
  data: Record<string, unknown>;
  createdAt: string;
}

/** One push message: what the phone shows, and where touching it leads. */
export interface Message {
  title: string;
  body: string;
  /** The app's screen, relative to the app's address: "#/month/2027-01". */
  url: string;
  /** A message replaces the one with the same tag on the device. */
  tag: string;
}

export function langOf(value: string | null | undefined): Lang {
  return value === 'en' ? 'en' : 'fr';
}

const texts = {
  fr: {
    testTitle: 'Notifications activées',
    testBody: 'Squirl vous préviendra ici de ce qui se passe dans le foyer.',
  },
  en: {
    testTitle: 'Notifications are on',
    testBody: 'Squirl will tell you here what happens in your household.',
  },
} as const;

/** The messages for one recipient's notifications, left together. */
export function compose(notifications: Notification[], lang: Lang): Message[] {
  const t = texts[lang];
  return notifications.map((notification) => {
    switch (notification.type) {
      case 'test':
      default:
        return { title: t.testTitle, body: t.testBody, url: '#/profile', tag: 'test' };
    }
  });
}

/** The push payload: Angular's service worker shows it and opens `url` on touch. */
export function payload(message: Message): string {
  return JSON.stringify({
    notification: {
      title: message.title,
      body: message.body,
      icon: 'icon-192.png',
      tag: message.tag,
      renotify: true,
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: message.url },
        },
      },
    },
  });
}
