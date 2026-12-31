import { Page, expect, test } from '@playwright/test';
import { api, joinAs, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/**
 * The browser's side of notifications, faked: the development server runs
 * without a service worker, and a headless browser has no push service. The
 * fake keeps its permission and subscription across reloads; `answer` is what
 * the user answers when the browser asks.
 */
async function fakePush(page: Page, answer: NotificationPermission = 'granted'): Promise<void> {
  await page.addInitScript((answer) => {
    const state = JSON.parse(localStorage.getItem('fakePush') ?? 'null') ?? {
      permission: 'default',
      endpoint: null,
    };
    const save = () => localStorage.setItem('fakePush', JSON.stringify(state));
    const subscription = () =>
      state.endpoint
        ? {
            endpoint: state.endpoint,
            toJSON: () => ({
              endpoint: state.endpoint,
              keys: { p256dh: 'BFakeDeviceKey', auth: 'fakeAuthSecret' },
            }),
            unsubscribe: async () => {
              state.endpoint = null;
              save();
              return true;
            },
          }
        : null;
    const registration = {
      pushManager: {
        getSubscription: async () => subscription(),
        subscribe: async () => {
          state.endpoint = `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`;
          save();
          return subscription();
        },
      },
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { ready: Promise.resolve(registration), getRegistration: async () => registration },
    });
    Object.assign(window, {
      PushManager: function PushManager() {},
      Notification: class {
        static get permission() {
          return state.permission;
        }
        static async requestPermission() {
          state.permission = answer;
          save();
          return answer;
        }
      },
    });
  }, answer);
}

/** The sender's public key, which the hosted sender generates on its first run. */
async function serverKey(page: Page): Promise<void> {
  await api(page, 'rpc/store_push_keys', {
    method: 'POST',
    admin: true,
    body: { p_public_key: 'BFakeServerPublicKey', p_private_key: {} },
  });
}

const endpoint = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('fakePush')!).endpoint as string | null);

test('notifications are turned on from the home card, then chosen type by type', async ({
  page,
  browser,
}) => {
  await fakePush(page);
  await newHousehold(page, 'Alex');
  await serverKey(page);
  await expect(page.getByTestId('push-card')).toHaveCount(0);

  // Offered once the household has its two members.
  await joinAs(page, browser, 'Sam');
  const card = page.getByTestId('push-card');
  await expect(card.getByRole('heading')).toHaveText('Être prévenu sur cet appareil ?');
  await expect(card).toContainText('Une saisie de Sam');

  await card.getByRole('button', { name: 'Activer les notifications' }).click();
  await expect(card.getByRole('heading')).toHaveText('Notifications activées sur cet appareil');
  await expect(card).toContainText('Une notification d’essai vient de partir.');
  const devices = await api<{ endpoint: string; device: string }[]>(
    page,
    'push_subscriptions?select=endpoint,device',
  );
  expect(devices).toEqual([{ endpoint: await endpoint(page), device: 'Android · Chrome' }]);

  await card.getByRole('link', { name: 'Choisir les notifications' }).click();
  await expect(page.getByRole('heading', { name: 'Régler les notifications' })).toBeVisible();
  const device = page.getByRole('switch', { name: /Recevoir les notifications/ });
  await expect(device).toBeChecked();
  await expect(page.getByText(/Android · Chrome · depuis le/)).toBeVisible();

  await page.getByRole('button', { name: 'Envoyer une notification d’essai' }).click();
  await expect(page.getByRole('status')).toHaveText('Notification d’essai envoyée.');

  // Every kind is on by default; one is turned off for all devices.
  const topics = page.getByTestId('topics').getByRole('switch');
  await expect(topics).toHaveCount(7);
  for (const topic of await topics.all()) {
    await expect(topic).toBeChecked();
  }
  await page.getByRole('switch', { name: /Une opération est saisie/ }).click();
  await expect(page.getByRole('switch', { name: /Une opération est saisie/ })).not.toBeChecked();
  expect(await api(page, 'notification_settings?select=muted')).toEqual([{ muted: ['operation'] }]);
  await page.reload();
  await expect(page.getByRole('switch', { name: /Une opération est saisie/ })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: /Un mois est préparé/ })).toBeChecked();

  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByTestId('push-state')).toHaveText('Activées sur cet appareil');

  // Turned off on this device.
  await page.getByTestId('notifications-link').click();
  await page.getByRole('switch', { name: /Recevoir les notifications/ }).click();
  await expect(page.getByRole('switch', { name: /Recevoir les notifications/ })).not.toBeChecked();
  expect(await api(page, 'push_subscriptions?select=id')).toEqual([]);
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByTestId('push-state')).toHaveText('Désactivées');

  // The home card stays hidden once answered.
  await page.goto('/#/home');
  await expect(page.getByTestId('household-name')).toBeVisible();
  await expect(page.getByTestId('push-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Plus tard' }).click();
  await page.reload();
  await expect(page.getByTestId('household-name')).toBeVisible();
  await expect(page.getByTestId('push-card')).toHaveCount(0);
});

test('signing out turns notifications off on this device', async ({ page, browser }) => {
  await fakePush(page);
  await newHousehold(page, 'Alex');
  await serverKey(page);
  await joinAs(page, browser, 'Sam');
  await page.getByRole('button', { name: 'Activer les notifications' }).click();
  await expect(page.getByText('Notifications activées sur cet appareil')).toBeVisible();
  const device = await endpoint(page);
  expect(device).toBeTruthy();

  await page.getByTestId('profile-link').click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/signin/);
  expect(await endpoint(page)).toBeNull();
  expect(
    await api(page, `push_subscriptions?select=id&endpoint=eq.${encodeURIComponent(device!)}`, {
      admin: true,
    }),
  ).toEqual([]);
});

test('blocked notifications explain how to allow them again', async ({ page, browser }) => {
  await fakePush(page, 'denied');
  await newHousehold(page, 'Alex');
  await serverKey(page);
  await joinAs(page, browser, 'Sam');
  await page.getByRole('button', { name: 'Activer les notifications' }).click();

  const card = page.getByTestId('push-card');
  await expect(card.getByRole('heading')).toHaveText('Notifications bloquées');
  await card.getByRole('link', { name: 'Voir comment les réautoriser' }).click();
  await expect(page.getByTestId('push-denied')).toContainText(
    'réglages du navigateur › Notifications › localhost:4300 › Autoriser',
  );
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByTestId('push-state')).toHaveText('Bloquées');
});

test('a browser without notifications suggests opening Squirl in the browser', async ({ page }) => {
  // As in a page opened from another app: no Push API.
  await page.addInitScript(() => {
    delete (window as { PushManager?: unknown }).PushManager;
  });
  await newHousehold(page, 'Alex');
  await page.goto('/#/notifications');
  const card = page.getByTestId('push-unsupported');
  await expect(card).toContainText('Ce navigateur ne reçoit pas de notifications.');
  await expect(card).toContainText(
    'Ouvert depuis une autre app (Gmail, WhatsApp…) ? Ouvrez Squirl dans votre navigateur.',
  );
  await expect(card).toContainText('Sinon, essayez avec Chrome, Edge, Firefox ou Safari à jour.');
});

test.describe('on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  });

  test('Squirl must be added to the home screen first', async ({ page }) => {
    // Safari has no Push API outside an app added to the home screen.
    await page.addInitScript(() => {
      delete (window as { PushManager?: unknown }).PushManager;
    });
    await newHousehold(page, 'Alex');
    await page.goto('/#/notifications');
    await expect(page.getByTestId('push-install')).toContainText(
      'Sur iPhone, installez d’abord Squirl',
    );
    await expect(page.getByTestId('push-install')).toContainText('Sur l’écran d’accueil');
    // The kinds of notifications can still be chosen for the member's other devices.
    await expect(page.getByTestId('topics').getByRole('switch')).toHaveCount(7);
  });

  test('once installed, blocked notifications lead to the iPhone settings', async ({ page }) => {
    // Opened from the home screen icon, after refusing notifications.
    await page.addInitScript(() => {
      if (!localStorage.getItem('fakePush')) {
        localStorage.setItem('fakePush', JSON.stringify({ permission: 'denied', endpoint: null }));
      }
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await fakePush(page, 'denied');
    await newHousehold(page, 'Alex');
    await page.goto('/#/notifications');
    await expect(page.getByTestId('push-denied')).toContainText(
      'Réglages de l’iPhone › Notifications › Squirl › Autoriser les notifications.',
    );
    await expect(page.getByTestId('push-denied')).not.toContainText('réglages du navigateur');
  });
});
