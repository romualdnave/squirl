import { CDPSession, Locator, Page, expect, test } from '@playwright/test';
import { newHousehold, openSettings } from './support';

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
