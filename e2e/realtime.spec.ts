import { expect, test } from '@playwright/test';
import { api, currentMonthFr, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('each member sees the other one’s changes without reloading', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  const sam = await joinAs(page, browser, 'Sam');
  // Alex's home lists Sam as soon as Sam has joined.
  await expect(page.getByTestId('members')).toContainText('Sam');

  // Alex starts the month: Sam's home offers to open it.
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await sam.getByTestId('current-month').click();
  await expect(sam.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));

  // A line added by Alex appears on Sam's month.
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill('Électricité');
  await sheet.getByText('Charge', { exact: true }).click();
  await sheet.getByLabel('Budget').fill('80');
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sam.locator('li[data-line="Électricité"]')).toBeVisible();
  await expect(sam.getByTestId('month-budget')).toContainText('80,00');

  // Sam pays it: Alex's totals follow.
  await sam.locator('li[data-line="Électricité"]').first().click();
  await sam
    .getByRole('dialog', { name: 'Électricité' })
    .getByRole('button', { name: /Marquer payé/ })
    .click();
  await expect(page.getByTestId('month-paid')).toContainText('80,00');

  // A treasury move made by Sam shows on Alex's home.
  await page.getByRole('link', { name: 'Foyer' }).click();
  const balance = page.getByTestId('treasury-card').locator('.big');
  await expect(balance).toHaveText(/^\s*0,00\s€\s*$/);
  const [household] = await api<{ id: string }[]>(sam, 'households?select=id');
  await api(sam, 'treasury_moves', {
    method: 'POST',
    body: {
      household_id: household.id,
      direction: 'in',
      label: 'Prime',
      amount: 120,
      occurred_on: `${monthKeyFromNow()}-02`,
    },
  });
  await expect(balance).toHaveText(/^\s*120,00\s€\s*$/);
});
