import { Page, expect, test } from '@playwright/test';
import { api, closedMonth, joinAs, monthKeyFromNow, newHousehold, ofMonth } from './support';

test.use({ locale: 'fr-FR' });

/** "septembre": a month key's name, as the app writes it in a sentence. */
function monthFr(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date(year, month - 1, 1));
}

/** A closed month with a 2 160 € budget and incomes 2 750 / 2 250 (shares 1 188 / 972). */
async function closedSplitMonth(page: Page): Promise<string> {
  const key = closedMonth();
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  const members = await api<{ user_id: string; display_name: string }[]>(
    page,
    'household_members?select=user_id,display_name',
  );
  const id = (name: string) => members.find((m) => m.display_name === name)!.user_id;
  await api(page, 'lines', {
    method: 'POST',
    admin: true,
    body: { month_id: monthId, label: 'Loyer', kind: 'charge', budget: 2160, position: 0 },
  });
  await api(page, 'month_members', {
    method: 'POST',
    admin: true,
    body: [
      { month_id: monthId, user_id: id('Alex'), income: 2750 },
      { month_id: monthId, user_id: id('Sam'), income: 2250 },
    ],
  });
  return key;
}

/** A closed month that overruns its budget by 45,20 €: the treasury goes negative. */
async function overrun(page: Page): Promise<string> {
  const key = closedMonth();
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: { month_id: monthId, label: 'Courses', kind: 'envelope', budget: 100, position: 0 },
  });
  await api(page, 'payments', {
    method: 'POST',
    admin: true,
    body: { line_id: line.id, amount: 145.2, paid_on: `${key}-10` },
  });
  return key;
}

test('a closed month shows the shares left unpaid, until they are marked', async ({
  page,
  browser,
}) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  const key = await closedSplitMonth(page);

  await page.goto(`/#/month/${key}`);
  const unpaid = page.getByTestId('unpaid-share');
  await expect(unpaid).toHaveCount(2);
  await expect(unpaid.first()).toContainText(/Votre part non versée : 1\s188,00\s€/);
  await expect(unpaid.last()).toContainText(/Part de Sam non versée : 972,00\s€/);

  await unpaid.last().getByRole('button', { name: 'Sam a versé : marquer sa part versée' }).click();
  const sheet = page.getByRole('dialog', { name: 'Confirmer le versement' });
  await expect(sheet).toContainText('Marquer la part de Sam comme versée ?');
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await expect(unpaid).toHaveCount(1);
  await expect(unpaid).toContainText('Votre part non versée');
});

test('a negative treasury is offered a deposit, or put off', async ({ page }) => {
  await newHousehold(page, 'Alex');
  const key = await overrun(page);

  await page.goto('/#/treasury');
  await expect(page.getByTestId('treasury-balance')).toContainText(/−45,20\s€/);
  const offer = page.getByTestId('catchup-card');
  await expect(offer).toContainText('Ramener la trésorerie à 0');

  await offer.getByRole('button', { name: /^Faire un apport de 45,20\s€$/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle opération' });
  await expect(sheet.getByRole('radio', { name: /Apport/ })).toBeChecked();
  await expect(sheet.getByLabel('Libellé')).toHaveValue(`Rattrapage ${ofMonth(monthFr(key))}`);
  await expect(sheet.getByLabel('Montant')).toHaveValue('45,20');
  await page.keyboard.press('Escape');

  await offer.getByRole('button', { name: 'Plus tard' }).click();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('treasury-balance')).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test('a negative treasury is caught up in the next month’s budget', async ({ page }) => {
  await newHousehold(page, 'Alex');
  const key = await overrun(page);
  const next = monthKeyFromNow(-1);

  await page.goto('/#/treasury');
  const offer = page.getByTestId('catchup-card');
  await offer
    .getByRole('button', { name: `L’ajouter au budget ${ofMonth(monthFr(next))}` })
    .click();
  await expect(page.getByTestId('catchup-pending')).toContainText(
    new RegExp(
      `Rattrapage de 45,20\\s€ ajouté au budget ${ofMonth(monthFr(next))} à sa préparation`,
    ),
  );

  // Preparing the next month adds the line.
  await api(page, 'rpc/prepare_month', { method: 'POST', body: { p_month: `${next}-01` } });
  await page.goto(`/#/month/${next}`);
  const line = page.locator(`li[data-line="Rattrapage ${ofMonth(monthFr(key))}"]`);
  await expect(line).toContainText('Rattrapage');
  await expect(line).toContainText('45,20');
  await expect(page.getByTestId('month-budget')).toHaveText(/45,20/);
  await line.click();
  await expect(page.getByTestId('catchup-explain')).toContainText('Aucun paiement n’y est attendu');
});
