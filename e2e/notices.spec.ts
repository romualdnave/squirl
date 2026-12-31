import { Page, expect, test } from '@playwright/test';
import { api, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** The signed-in member's account. */
const accountOf = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))!;
    return (JSON.parse(localStorage.getItem(key)!) as { user: { id: string } }).user.id;
  });

test('the bell opens the notifications, and what they open leads back to them', async ({
  page,
  browser,
}) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  const key = monthKeyFromNow();
  const month = `${key}-01`;
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: month },
  });
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: { month_id: monthId, label: 'Courses', kind: 'envelope', budget: 400, position: 0 },
  });
  const user_id = await accountOf(page);
  const entry = { author: 'Sam', label: 'Courses', amount: 1800, kind: 'refund', line: line.id };

  // The bell counts them as they come.
  const bell = page.getByTestId('bell');
  await expect(bell).toHaveAccessibleName('Notifications');
  await api(page, 'notices', {
    method: 'POST',
    admin: true,
    body: [
      { user_id, type: 'N3', month, entries: [entry], created_at: daysAgo(0) },
      {
        user_id,
        type: 'R6',
        month,
        entries: [{ rest: 140803 }],
        created_at: daysAgo(35),
      },
      // Enough of them to scroll.
      ...Array.from({ length: 12 }, (_, i) => ({
        user_id,
        type: 'N3',
        month,
        entries: [entry, entry],
        created_at: daysAgo(40 + i),
      })),
    ],
  });
  await expect(bell).toHaveAccessibleName('Notifications, 14 non lues');
  await expect(bell).toContainText('9+');

  // Opened from a screen, the list leads back to it.
  await page.goto('/#/treasury');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trésorerie');
  await bell.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notifications');
  await expect(bell).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText('Aujourd’hui');
  await expect(page.getByText('Les notifications sont gardées 90 jours.')).toBeVisible();
  const refund = page.getByRole('link', { name: /Sam : Courses/ });
  await expect(refund).toContainText('Remboursement de 18,00 €');
  await expect(refund.getByLabel('Non lue')).toBeVisible();

  // An entry opens its month on its line; its way back is the list.
  await refund.click();
  await expect(page).toHaveURL(new RegExp(`#/month/${key}\\?line=${line.id}$`));
  await expect(page.locator(`[data-line-id="${line.id}"]`)).toBeVisible();
  // All read since the list was opened.
  await expect(bell).toHaveAccessibleName('Notifications');
  await page.getByRole('link', { name: 'Retour : Notifications' }).click();
  // Still marked as new during this visit.
  await expect(refund.getByLabel('Non lue')).toBeVisible();

  // Further down the list: back at the same place.
  const reminder = page.getByRole('link', { name: /reste à verser/ });
  const last = page.getByRole('link', { name: /Sam a saisi 2 opérations/ }).last();
  await last.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => window.scrollY);
  expect(scroll).toBeGreaterThan(200);
  await last.click();
  await expect(page.getByRole('link', { name: 'Retour : Notifications' })).toBeVisible();
  await page.goBack();
  await expect(last).toBeInViewport();
  await last.click();
  await page.getByRole('link', { name: 'Retour : Notifications' }).click();
  await expect(last).toBeInViewport();

  // A share opens the split, which leads back to the list too.
  await reminder.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Répartition');
  await page.getByRole('link', { name: 'Retour : Notifications' }).click();

  // The cog opens the settings, and they lead back to the list.
  await page.getByTestId('notices-settings').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Régler les notifications');
  await page.getByRole('link', { name: 'Retour : Notifications' }).click();
  await page.getByRole('link', { name: 'Retour : Trésorerie' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Trésorerie');

  // Opened again: nothing new.
  await bell.click();
  await expect(refund).toBeVisible();
  await expect(page.getByLabel('Non lue')).toHaveCount(0);
});

test('the bell and the profile line up, and the longest title keeps to one line', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await newHousehold(page, 'Alex');
  await page.goto('/#/household');
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('Réglages du foyer');
  const middle = async (id: string) => {
    const box = (await page.getByTestId(id).boundingBox())!;
    return box.y + box.height / 2;
  };
  expect(await middle('bell')).toBeCloseTo(await middle('profile-link'), 1);
  expect((await title.boundingBox())!.height).toBeLessThan(32);
});
