import { Locator, Page, expect, test } from '@playwright/test';
import { api, currentMonthFr, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

const data = '**/rest/v1/**';

/** Holds the answers of the database until the returned function is called. */
async function hold(page: Page): Promise<() => void> {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(data, async (route) => {
    await released;
    await route.continue();
  });
  return release;
}

/** Opens an address as if the app had just been launched. */
async function launch(page: Page, address: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(address);
}

/** The top and height of each card, to the pixel. */
const cards = (page: Page) =>
  page.locator('main .card').evaluateAll((all) =>
    all.map((card) => {
      const { top, height } = card.getBoundingClientRect();
      return { top, height };
    }),
  );

/**
 * Tries again until the screen shows. The app may be quicker: it reloads by
 * itself when it is back online or hears of a change.
 */
async function tryAgain(page: Page, loaded: Locator): Promise<void> {
  await expect(async () => {
    const retry = page.getByRole('button', { name: 'Réessayer' });
    if (await retry.isVisible()) {
      await retry.click({ timeout: 1000 });
    }
    await expect(loaded).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
}

async function withCurrentMonth(page: Page): Promise<void> {
  await newHousehold(page, 'Camille');
  await page.getByRole('button', { name: /Commencer/ }).click();
  await expect(page.getByTestId('month-stats')).toBeVisible();
}

test('the home opens on placeholders, and nothing moves once it is loaded', async ({ page }) => {
  await withCurrentMonth(page);
  // A first visit tells which cards this home has.
  await launch(page, '/#/home');
  await expect(page.getByTestId('treasury-card')).toBeVisible();
  await expect(page.locator('.facts .pill.ok')).toBeVisible();

  const release = await hold(page);
  await launch(page, '/#/home');
  await expect(page.getByTestId('skeleton')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Chargement…');
  await expect(page.locator('.tagline')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  const before = await cards(page);

  release();
  await expect(page.locator('.facts .pill.ok')).toBeVisible();
  await expect(page.getByTestId('skeleton')).toHaveCount(0);
  const after = await cards(page);
  expect(after).toHaveLength(before.length);
  after.forEach((card, i) => {
    expect(Math.abs(card.top - before[i].top)).toBeLessThan(3);
    expect(Math.abs(card.height - before[i].height)).toBeLessThan(3);
  });
});

test('each screen opens on its own placeholders', async ({ page }) => {
  await withCurrentMonth(page);
  const month = `/#/month/${monthKeyFromNow()}`;
  for (const [address, title, loaded] of [
    [month, currentMonthFr(true), page.getByTestId('month-stats')],
    [`${month}/split`, 'Répartition', page.getByTestId('split-budget')],
    ['/#/treasury', 'Trésorerie', page.getByTestId('treasury-balance')],
    ['/#/months', 'Tous les mois', page.locator('[data-month]')],
    ['/#/categories', 'Catégories', page.getByTestId('categories')],
  ] as const) {
    const release = await hold(page);
    await launch(page, address);
    await expect(page.getByTestId('skeleton')).toBeVisible();
    await expect(page.locator('main h1')).toHaveText(title);
    release();
    await expect(loaded).toBeVisible();
    await expect(page.getByTestId('skeleton')).toHaveCount(0);
  }
});

test('a launch that fails says so, and can be tried again', async ({ page }) => {
  await withCurrentMonth(page);
  await page.route(data, (route) => route.fulfill({ status: 400, json: { message: 'down' } }));
  await launch(page, '/#/treasury');
  await expect(page.getByTestId('load-error')).toBeVisible();
  await expect(page.getByTestId('skeleton')).toHaveCount(0);

  await page.unroute(data);
  await tryAgain(page, page.getByTestId('treasury-balance'));
  await expect(page.getByTestId('load-error')).toHaveCount(0);
});

test('a screen that fails to load says so, and can be tried again', async ({ page }) => {
  await withCurrentMonth(page);
  await page.getByTestId('month-back').click();
  await expect(page.getByTestId('treasury-card')).toBeVisible();
  await page.route(data, (route) => route.fulfill({ status: 400, json: { message: 'down' } }));
  await page.getByTestId('all-months-link').click();
  await expect(page.getByTestId('load-error')).toBeVisible();

  await page.unroute(data);
  await tryAgain(page, page.locator('[data-month]'));
});

test('settings wait for what they show', async ({ page }) => {
  await newHousehold(page, 'Camille');
  await api(page, 'rpc/set_notification_muted', { method: 'POST', body: { p_muted: ['income'] } });

  let release = await hold(page);
  await page.getByTestId('settings-link').click();
  await expect(page.getByTestId('skeleton')).toBeVisible();
  await expect(page.getByTestId('duo-card')).toHaveCount(0);
  release();
  await expect(page.getByTestId('duo-card')).toBeVisible();

  await page.getByTestId('profile-link').click();
  release = await hold(page);
  await page.getByRole('link', { name: /Notifications/ }).click();
  const topics = page.getByTestId('topics');
  await expect(topics).toContainText('Mon revenu est attendu');
  await expect(topics.getByRole('switch')).toHaveCount(0);
  release();
  await expect(topics.getByRole('switch', { name: /Mon revenu est attendu/ })).not.toBeChecked();
});

test('a launch shows its first read, even when live updates connect meanwhile', async ({
  page,
}) => {
  await withCurrentMonth(page);
  // The first read is slower than the connection, which asks for another one
  // once it is ready: that one stays unanswered until the first has shown.
  let reads = 0;
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/rest/v1/month_summaries?*budget*', async (route) => {
    await (++reads === 1 ? new Promise((resolve) => setTimeout(resolve, 3000)) : released);
    await route.continue();
  });
  await launch(page, '/#/months');
  await expect(page.locator('[data-month]').first()).toBeVisible();
  // It reads again, for what may have changed before the connection.
  await expect.poll(() => reads).toBe(2);
  release();
});
