import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { Auth } from './auth';
import { call } from './call';
import { Supabase } from './supabase';

/**
 * Where notifications stand on this device:
 * - unsupported: the browser cannot receive them;
 * - install: an iPhone or iPad, where Safari sends them only to an app added
 *   to the home screen (iOS 16.4 or later);
 * - denied: refused; only the browser's settings can allow them again;
 * - off: possible, not enabled;
 * - on: enabled for the signed-in account.
 */
export type PushState = 'unsupported' | 'install' | 'denied' | 'off' | 'on';

export interface PushEnvironment {
  /** The browser has the Push API and a service worker. */
  supported: boolean;
  /** An iPhone or iPad. */
  ios: boolean;
  /** Opened from the home screen icon. */
  standalone: boolean;
  permission: NotificationPermission;
  /** This device has a push subscription. */
  subscribed: boolean;
}

export function pushState(env: PushEnvironment): PushState {
  if (!env.supported) {
    return env.ios && !env.standalone ? 'install' : 'unsupported';
  }
  if (env.permission === 'denied') {
    return 'denied';
  }
  return env.permission === 'granted' && env.subscribed ? 'on' : 'off';
}

/**
 * "iPhone" or "iPad", or null on any other device. An iPad in desktop mode
 * reads as a Mac: its touch screen gives it away.
 */
export function appleDevice(
  userAgent: string,
  platform = '',
  maxTouchPoints = 0,
): 'iPhone' | 'iPad' | null {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone';
  if (/iPad/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1)) return 'iPad';
  return null;
}

/** "iPhone", "Android · Chrome", "Mac · Safari": enough to tell devices apart. */
export function deviceName(userAgent: string): string {
  const system = /iPhone/.test(userAgent)
    ? 'iPhone'
    : /iPad/.test(userAgent)
      ? 'iPad'
      : /Android/.test(userAgent)
        ? 'Android'
        : /Windows/.test(userAgent)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(userAgent)
            ? 'Mac'
            : /Linux/.test(userAgent)
              ? 'Linux'
              : '';
  if (system === 'iPhone' || system === 'iPad') {
    return system;
  }
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /SamsungBrowser\//.test(userAgent)
        ? 'Samsung Internet'
        : /Chrome\//.test(userAgent)
          ? 'Chrome'
          : /Safari\//.test(userAgent)
            ? 'Safari'
            : '';
  return [system, browser].filter(Boolean).join(' · ');
}

/** The base64url public key, as the Push API wants it. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export interface PushDevice {
  device: string | null;
  createdAt: string;
}

/** Thrown when the server has no key yet, or the service worker is not there. */
export class PushUnavailable extends Error {
  constructor() {
    super('Push notifications are unavailable');
  }
}

/**
 * Notifications on this device (spec §12.4): enabled device by device, always
 * on a gesture of the user. The subscription is kept with the signed-in
 * account; signing out removes it, so the next account starts disabled.
 */
@Injectable({ providedIn: 'root' })
export class Push {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);
  private readonly window = inject(DOCUMENT).defaultView!;

  readonly state = signal<PushState>('unsupported');
  /** False until `state` was first read: it may take a few seconds. */
  readonly known = signal(false);
  /** This device as saved, once enabled. */
  readonly device = signal<PushDevice | null>(null);
  /** An iPhone or iPad, whose notification settings are the device's, not the browser's. */
  readonly appleDevice = appleDevice(
    this.window.navigator.userAgent,
    this.window.navigator.platform,
    this.window.navigator.maxTouchPoints,
  );

  private get supported(): boolean {
    const w = this.window as Window & { PushManager?: unknown; Notification?: unknown };
    return 'serviceWorker' in w.navigator && !!w.PushManager && !!w.Notification;
  }

  private environment(subscribed: boolean): PushEnvironment {
    const navigator = this.window.navigator;
    const ios = this.appleDevice !== null;
    const standalone =
      this.window.matchMedia?.('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    return {
      supported: this.supported,
      ios,
      standalone,
      permission: this.supported ? Notification.permission : 'default',
      subscribed,
    };
  }

  /** The service worker's registration; null if it is not running (development). */
  private async registration(timeout = 10_000): Promise<ServiceWorkerRegistration | null> {
    if (!this.supported) {
      return null;
    }
    return Promise.race([
      this.window.navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeout)),
    ]);
  }

  private async subscription(timeout?: number): Promise<PushSubscription | null> {
    const registration = await this.registration(timeout);
    return (await registration?.pushManager.getSubscription()) ?? null;
  }

  /** Reads where this device stands. */
  async refresh(): Promise<PushState> {
    try {
      return await this.read();
    } finally {
      this.known.set(true);
    }
  }

  private async read(): Promise<PushState> {
    const subscription = this.supported ? await this.subscription(3_000) : null;
    let device: PushDevice | null = null;
    if (subscription && this.auth.user()) {
      const rows = await call(
        this.supabase.client
          .from('push_subscriptions')
          .select('device, created_at')
          .eq('endpoint', subscription.endpoint),
      ).catch(() => []);
      const row = (rows as { device: string | null; created_at: string }[])[0];
      device = row ? { device: row.device, createdAt: row.created_at } : null;
    }
    const state = pushState(this.environment(!!subscription && !!device));
    this.state.set(state);
    this.device.set(state === 'on' ? device : null);
    return state;
  }

  /**
   * Asks the browser, then subscribes this device and sends a test
   * notification. Returns the resulting state: "denied" if refused.
   */
  async enable(): Promise<PushState> {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return this.refresh();
    }
    const key = (await call(this.supabase.client.rpc('push_public_key'))) as string | null;
    const registration = await this.registration();
    if (!key || !registration) {
      throw new PushUnavailable();
    }
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(key),
      }));
    await this.save(subscription);
    await this.test();
    return this.refresh();
  }

  /** Stops notifications on this device. */
  async disable(): Promise<void> {
    const subscription = await this.subscription();
    if (subscription) {
      await call(
        this.supabase.client
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', subscription.endpoint),
      );
      await subscription.unsubscribe();
    }
    await this.refresh();
  }

  /** Sends a test notification to this device. */
  async test(): Promise<void> {
    const subscription = await this.subscription();
    if (!subscription) {
      throw new PushUnavailable();
    }
    await call(
      this.supabase.client.rpc('send_test_notification', { p_endpoint: subscription.endpoint }),
    );
  }

  /**
   * After signing in: an enabled device follows the account signed in on it.
   * Does nothing when notifications are not enabled here.
   */
  async sync(): Promise<void> {
    if (!this.supported || Notification.permission !== 'granted' || !this.auth.user()) {
      await this.refresh();
      return;
    }
    const subscription = await this.subscription(3_000);
    if (subscription) {
      await this.save(subscription).catch(() => undefined);
    }
    await this.refresh();
  }

  private synced = false;

  /** `sync`, once per launch of the app: the household home calls it. */
  async syncOnce(): Promise<void> {
    if (!this.synced) {
      this.synced = true;
      await this.sync().catch(() => undefined);
    }
  }

  /** Before signing out: this device stops receiving the account's notifications. */
  async forget(): Promise<void> {
    if (!this.supported) {
      return;
    }
    const subscription = await this.subscription(3_000);
    if (!subscription) {
      return;
    }
    await call(
      this.supabase.client
        .from('push_subscriptions')
        .delete()
        .eq('endpoint', subscription.endpoint),
    ).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
    this.state.set('off');
    this.device.set(null);
  }

  private async save(subscription: PushSubscription): Promise<void> {
    const json = subscription.toJSON();
    await call(
      this.supabase.client.rpc('save_push_subscription', {
        p_endpoint: subscription.endpoint,
        p_p256dh: json.keys?.['p256dh'] ?? '',
        p_auth: json.keys?.['auth'] ?? '',
        p_device: deviceName(this.window.navigator.userAgent),
      }),
    );
  }
}
