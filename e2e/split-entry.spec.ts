import { Page, expect, test } from '@playwright/test';
import { api, monthKeyFromNow, newHousehold, signUp, uniqueEmail } from './support';

test.use({ locale: 'fr-FR' });

async function addLine(page: Page, label: string, budget: string): Promise<void> {
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill(label);
  await sheet.getByLabel('Budget').fill(budget);
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sheet).toHaveCount(0);
}

/** Prepares a month through the API, and opens it. */
async function openMonth(page: Page, offset: number): Promise<string> {
  const key = monthKeyFromNow(offset);
  await api(page, 'rpc/prepare_month', { method: 'POST', body: { p_month: `${key}-01` } });
  await page.goto(`/#/month/${key}`);
  await expect(page.getByTestId('month-stats')).toBeVisible();
  return key;
}

test('the month says what its split asks for, until every share is paid', async ({ page }) => {
  await page.goto('/#/signup');
  await signUp(page, 'Alex', uniqueEmail('alex'));
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByLabel('Son prénom (facultatif)').fill('Sam');
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await expect(page.getByTestId('household-name')).toBeVisible();
  await openMonth(page, 0);

  // The current month has no button fixed at the foot of the screen.
  const entry = page.getByTestId('split-entry');
  await expect(page.locator('.dock')).toHaveCount(0);
  await expect(entry).toContainText('Revenus à saisir');
  await addLine(page, 'Loyer', '2160');
  const added = page.getByTestId('line-added');
  await expect(added).toHaveText('Ligne ajoutée.');

  await entry.click();
  await page.getByLabel('Revenu de Alex').fill('2750');
  await page.getByLabel('Revenu de Alex').press('Tab');
  await expect(page.getByLabel('Revenu de Alex')).toHaveValue('2750,00');
  await page.getByTestId('back').click();
  await expect(entry).toContainText('Revenu de Sam à saisir');
  await entry.click();
  await page.getByLabel('Revenu de Sam').fill('2250');
  await page.getByLabel('Revenu de Sam').press('Tab');
  await expect(page.locator('[data-member="Sam"]').getByTestId('share')).toHaveText(/972,00/);
  await page.getByTestId('back').click();
  await expect(entry).toContainText(/Il reste 2\s160,00\s€ à verser/);
  await expect(entry).toContainText(/Vous 1\s188,00\s€ · Sam 972,00\s€/);

  // Each share paid, in full.
  await entry.click();
  for (const name of ['Alex', 'Sam']) {
    const card = page.locator(`[data-member="${name}"]`);
    await card.getByRole('button', { name: /^(J’ai versé|Marquer)/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Confirmer le versement' });
    await sheet.getByRole('button', { name: /^Confirmer/ }).click();
    await expect(sheet).toHaveCount(0);
  }
  await page.getByTestId('back').click();
  await expect(entry).toContainText('Parts versées');

  // A new line: what it leaves to pay is said at once, and leads to the split.
  await addLine(page, 'Cadeau', '100');
  await expect(added).toContainText(/Il reste 100,00\s€ à verser/);
  await expect(entry).toContainText(/Vous 55,00\s€ · Sam 45,00\s€/);
  await added.getByRole('link', { name: 'Voir' }).click();
  await expect(page).toHaveURL(/\/split$/);
});

test('someone alone keeps a plain way to the split, and a new line goes at the end', async ({
  page,
}) => {
  await newHousehold(page, 'Kim');
  await openMonth(page, 0);
  const entry = page.getByTestId('split-entry');
  await expect(entry).toHaveText('Répartition');
  const add = page.getByRole('button', { name: 'Ajouter une ligne' });
  await expect(add).toBeVisible();
  // Not offered while only some lines show.
  await page.getByRole('button', { name: /^À payer/ }).click();
  await expect(add).toHaveCount(0);

  // In preparation, the button stays at the foot of the screen.
  await openMonth(page, 1);
  await expect(page.locator('.dock').getByRole('button')).toHaveText('+ Ajouter une ligne');
  await expect(entry).toHaveText('Répartition');
  await addLine(page, 'Loyer', '900');
  const added = (await page.getByTestId('line-added').boundingBox())!;
  const dock = (await page.locator('.dock').boundingBox())!;
  expect(added.y + added.height).toBeLessThanOrEqual(dock.y);
});
