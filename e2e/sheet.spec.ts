import { CDPSession, Locator, Page, expect, test } from '@playwright/test';
import { currentMonthFr, newHousehold, openSettings } from './support';

test.use({ locale: 'fr-FR', hasTouch: true });

/** Drags a finger down from the middle of `from`, `distance` pixels in `steps` moves. */
async function swipe(
  cdp: CDPSession,
  page: Page,
  from: Locator,
  distance: number,
  { steps = 8, pause = 16 } = {},
): Promise<void> {
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let step = 1; step <= steps; step++) {
    await page.waitForTimeout(pause);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + (distance * step) / steps }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('a bottom sheet closes when swiped down far enough, and goes back otherwise', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');
  await openSettings(page);
  const cdp = await page.context().newCDPSession(page);

  await page.getByRole('button', { name: 'Modifier : Nom du foyer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nom du foyer' });
  await expect(sheet).toBeVisible();
  const heading = sheet.getByRole('heading', { name: 'Nom du foyer' });

  // A short, slow drag: the sheet follows, then goes back into place.
  await swipe(cdp, page, heading, 40, { steps: 10, pause: 60 });
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveCSS('transform', 'none');

  // Far enough: it slides out and closes, like the close button.
  await swipe(cdp, page, heading, 220);
  await expect(sheet).toBeHidden();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages du foyer');
});

test('the page behind a bottom sheet does not scroll', async ({ page }) => {
  // Short enough for the settings to scroll.
  await page.setViewportSize({ width: 412, height: 500 });
  await newHousehold(page, 'Alex');
  await openSettings(page);
  const cdp = await page.context().newCDPSession(page);
  const scrolled = () => page.evaluate(() => window.scrollY);

  await page.getByRole('button', { name: 'Modifier : Nom du foyer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nom du foyer' });
  await expect(sheet).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
  ).toBeGreaterThan(50);
  const before = await scrolled();

  // Up, from the sheet and from the backdrop: nothing moves.
  await swipe(cdp, page, sheet.getByRole('heading', { name: 'Nom du foyer' }), -150);
  expect(await scrolled()).toBe(before);
  await swipe(cdp, page, page.locator('sq-sheet .scrim'), -150);
  expect(await scrolled()).toBe(before);
  await expect(sheet).toBeVisible();

  // Down: the sheet closes, the page is where it was and scrolls again.
  await swipe(cdp, page, sheet.getByRole('heading', { name: 'Nom du foyer' }), 220);
  await expect(sheet).toBeHidden();
  expect(await scrolled()).toBe(before);
  await swipe(cdp, page, page.getByRole('heading', { level: 1 }), -150);
  await expect.poll(scrolled).toBeGreaterThan(before);
});

test('the list of kinds explains each one, and closes without closing the sheet', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  const kind = sheet.getByLabel('Type');
  const pot = kind.locator('option[value="pot"]');
  await expect(kind).toHaveValue('charge');
  await expect(sheet.locator('#line-kind-hint')).toHaveText('Un paiement attendu dans le mois');

  // Open, the list explains every kind; the one chosen is then named in the field.
  await kind.click();
  await expect(pot).toBeVisible();
  await expect(pot).toContainText('Provision pour une dépense annuelle');
  await pot.click();
  await expect(pot).toBeHidden();
  await expect(kind).toHaveValue('pot');
  await expect(kind.locator('button')).toHaveText('Cagnotte');
  await expect(sheet.locator('#line-kind-hint')).toHaveText('Provision pour une dépense annuelle');
  await expect(sheet.getByLabel('Montant annuel, divisé par 12')).toBeVisible();

  // Escape closes the list, then the sheet.
  await kind.click();
  await expect(pot).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pot).toBeHidden();
  await expect(sheet).toBeVisible();

  // A finger moving down an open list does not pull the sheet.
  const cdp = await page.context().newCDPSession(page);
  await kind.click();
  await expect(pot).toBeVisible();
  await swipe(cdp, page, kind.locator('option[value="charge"]'), 160);
  await expect(sheet).toBeVisible();
  await expect(sheet).toHaveCSS('transform', 'none');

  // Touching the backdrop closes the list first, and keeps what was entered.
  if (!(await pot.isVisible())) {
    await kind.click();
  }
  await expect(pot).toBeVisible();
  await page.touchscreen.tap(200, 10);
  await expect(pot).toBeHidden();
  await expect(sheet).toBeVisible();
  await page.touchscreen.tap(200, 10);
  await expect(sheet).toBeHidden();
});
