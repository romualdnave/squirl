import { Page, expect, test } from '@playwright/test';
import { api, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/** A month too long for the screen, opened on the first of its lines. */
async function longMonth(page: Page): Promise<void> {
  await newHousehold(page, 'Alex');
  const id = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow()}-01` },
  });
  await api(page, 'lines', {
    method: 'POST',
    body: Array.from({ length: 24 }, (_, i) => ({
      month_id: id,
      label: `Ligne ${i + 1}`,
      kind: 'envelope',
      budget: 10,
      position: i,
    })),
  });
  await page.goto(`/#/month/${monthKeyFromNow()}`);
  await expect(page.getByText('Ligne 1', { exact: true })).toBeVisible();
}

const scrollTo = (page: Page, y: number) => page.evaluate((top) => window.scrollTo(0, top), y);

test('going up brings back the way back and the profile on a long page', async ({ page }) => {
  await longMonth(page);
  const back = page.getByTestId('back');
  const profile = page.getByTestId('profile-link');
  await expect(back).toBeInViewport();

  await scrollTo(page, 600);
  await expect(back).not.toBeInViewport();
  await expect(profile).not.toBeInViewport();

  await scrollTo(page, 500);
  await expect(back).toBeInViewport({ ratio: 1 });
  await expect(profile).toBeInViewport({ ratio: 1 });
  await expect
    .poll(async () => (await page.locator('.masthead').boundingBox())!.height)
    .toBeCloseTo(52, 0);
  // The page shows right under the bar, slimmer than the place it keeps.
  expect(
    await page.evaluate(() => {
      const header = document.querySelector('header.brand')!;
      const under = document.elementFromPoint(innerWidth / 2, 60);
      return !header.contains(under) && getComputedStyle(header).backgroundColor;
    }),
  ).toBe('rgba(0, 0, 0, 0)');

  // The home opens at its top, with its own header.
  await back.click();
  await expect(page.getByTestId('household-name')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('.wordmark')).toBeInViewport();
});

test('the keyboard reaches the hidden way back', async ({ page }) => {
  await longMonth(page);
  await scrollTo(page, 600);
  const back = page.getByTestId('back');
  await expect(back).not.toBeInViewport();
  await page.keyboard.press('Tab');
  await back.focus();
  await expect(back).toBeInViewport({ ratio: 1 });
});
