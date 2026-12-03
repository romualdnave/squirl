import { expect, test } from '@playwright/test';
import { api, currentMonthFr, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

function amount(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/ /g, '\\s')}\\s*$`);
}

const thisMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date());

test('the treasury adds up closed months and moves', async ({ page }) => {
  await newHousehold(page, 'Alex');

  // Last month: 56,20 under budget, and a weekend paid from the treasury.
  const previous = monthKeyFromNow(-1);
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${previous}-01` },
  });
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    body: { month_id: previousId, label: 'Loyer', kind: 'charge', budget: 1000, position: 0 },
  });
  await api(page, 'payments', {
    method: 'POST',
    body: { line_id: line.id, amount: 943.8, paid_on: `${previous}-05` },
  });
  const [household] = await api<{ id: string }[]>(page, 'households?select=id');
  await api(page, 'treasury_moves', {
    method: 'POST',
    body: {
      household_id: household.id,
      direction: 'out',
      label: 'Week-end à la mer',
      amount: 300,
      occurred_on: `${previous}-20`,
    },
  });

  // Preparing this month closes the previous one: its delta goes to the treasury.
  await page.reload();
  await page.getByRole('button', { name: `+ Préparer ${currentMonthFr()}` }).click();
  await page
    .getByRole('dialog', { name: `Préparer ${currentMonthFr()}` })
    .getByRole('button', { name: `Préparer ${currentMonthFr()}` })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await page.getByRole('link', { name: 'Foyer' }).click();

  const card = page.getByTestId('treasury-card');
  await expect(card).toContainText(/−243,80\s€/);
  await expect(card).toContainText(/\+56,20\s€\s*reportés de \S+ le 1er/);
  await expect(card).toContainText(`Le delta de ${thisMonth} sera reporté le 1er`);

  await card.click();
  await expect(page.getByRole('heading', { name: 'Trésorerie' })).toBeVisible();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('−243,80 €'));
  const history = page.getByTestId('treasury-history');
  await expect(history.locator('li')).toHaveText([
    /Excédent de .*Report · 1er .*\+56,20/,
    /Week-end à la mer.*Retrait · 20 .*Alex.*−300,00/,
  ]);
  // A move dated in a closed month can no longer be changed.
  await expect(history.getByRole('button', { name: /Week-end à la mer/ })).toBeDisabled();

  // A deposit, then corrected.
  await page.getByRole('button', { name: 'Apport', exact: true }).click();
  let sheet = page.getByRole('dialog', { name: 'Apport' });
  await expect(sheet).toContainText(/Trésorerie : −243,80\s€/);
  await sheet.getByLabel('Libellé').fill('Prime');
  await sheet.getByLabel('Montant').fill('500');
  await sheet.getByRole('button', { name: /^Apporter 500,00\s€$/ }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('256,20 €'));

  await history.getByRole('button', { name: /Prime/ }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier l’apport' });
  await sheet.getByLabel('Montant').fill('450');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('206,20 €'));

  // No new move in a closed month.
  await page.getByRole('button', { name: 'Retrait', exact: true }).click();
  sheet = page.getByRole('dialog', { name: 'Retrait' });
  await sheet.getByLabel('Libellé').fill('Oubli');
  await sheet.getByLabel('Montant').fill('10');
  await sheet.getByLabel('Date').fill(`${previous}-15`);
  await sheet.getByRole('button', { name: /^Retirer 10,00\s€$/ }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    'Ce mouvement est daté d’un mois clos : il n’est plus modifiable.',
  );
  await page.keyboard.press('Escape');

  // Each month shows its moves, outside its budget.
  await page.goto(`/#/month/${monthKeyFromNow()}`);
  await expect(page.getByTestId('month-treasury')).toContainText(/Prime.*\+450,00/);
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 000,00'));
  await page.goto(`/#/month/${previous}`);
  await expect(page.getByTestId('month-treasury')).toContainText(/Week-end à la mer.*−300,00/);
  await expect(page.getByTestId('month-delta')).toHaveText(amount('56,20'));
  await expect(page.getByText(`Reporté en trésorerie le 1er ${thisMonth}.`)).toBeVisible();

  // Deleting the deposit brings the balance back.
  await page.goto('/#/treasury');
  await history.getByRole('button', { name: /Prime/ }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier l’apport' });
  await sheet.getByRole('button', { name: 'Supprimer' }).click();
  await sheet.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('−243,80 €'));
});
