import { Page, expect, test } from '@playwright/test';
import { api, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/** Scrolls to the end of the page, and checks that the buttons stay at the foot of the screen. */
async function staysAtTheFoot(page: Page): Promise<void> {
  const dock = page.locator('.dock');
  const below = () =>
    dock.evaluate((el) => Math.round(window.innerHeight - el.getBoundingClientRect().bottom));
  await expect.poll(below).toBe(0);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
  expect(await below()).toBe(0);
  // Chromium does not lose the bar the way iPhone does: this keeps the layer that holds it there.
  await expect(dock).toHaveCSS('will-change', 'transform');
}

test('the buttons of a month in preparation and of the treasury stay in place while the page scrolls', async ({
  page,
}) => {
  // Short enough for both screens to scroll.
  await page.setViewportSize({ width: 412, height: 360 });
  await newHousehold(page, 'Alex');
  const next = monthKeyFromNow(1);
  await api(page, 'rpc/prepare_month', { method: 'POST', body: { p_month: `${next}-01` } });
  await page.goto(`/#/month/${next}`);
  await expect(page.getByTestId('month-stats')).toBeVisible();
  await staysAtTheFoot(page);

  // They still answer to a tap, and stay under the sheet that they open.
  await page.getByRole('button', { name: 'Ajouter une ligne' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Fermer' }).tap();
  await expect(sheet).toHaveCount(0);
  await page.getByTestId('split-entry').tap();
  await expect(page).toHaveURL(/\/split$/);

  await page.goto('/#/treasury');
  await expect(page.getByTestId('treasury-balance')).toBeVisible();
  await staysAtTheFoot(page);
});
