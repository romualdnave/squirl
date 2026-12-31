import { expect, test } from '@playwright/test';
import { api, closedMonth, currentMonthFr, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('a month is prepared from its comments; a closed month is locked', async ({ page }) => {
  await newHousehold(page, 'Alex');

  // A closed month, with a comment on a line and one on the month.
  const previous = closedMonth();
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${previous}-01` },
  });
  const rent = crypto.randomUUID();
  await api(page, 'lines', {
    method: 'POST',
    admin: true,
    body: [
      {
        id: rent,
        month_id: previousId,
        label: 'Loyer',
        kind: 'charge',
        budget: 1000,
        position: 0,
        recurring: true,
        comment: null,
      },
      {
        id: crypto.randomUUID(),
        month_id: previousId,
        label: 'Électricité',
        kind: 'charge',
        budget: 80,
        position: 1,
        recurring: true,
        comment: 'Passer à 95 € le mois prochain',
      },
      {
        id: crypto.randomUUID(),
        month_id: previousId,
        label: 'Cadeau',
        kind: 'envelope',
        budget: 50,
        position: 2,
        recurring: false,
        comment: 'Une seule fois',
      },
    ],
  });
  await api(page, 'payments', {
    method: 'POST',
    admin: true,
    body: { line_id: rent, amount: 1000, label: 'Virement', paid_on: `${previous}-05` },
  });
  await api(page, `months?id=eq.${previousId}`, {
    method: 'PATCH',
    admin: true,
    body: { comment: 'Noël chez nous' },
  });

  // Preparing this month shows the comments of the latest month; a budget is adjusted on the way.
  await page.reload();
  await page.getByRole('button', { name: `+ Préparer ${currentMonthFr()}` }).click();
  const sheet = page.getByRole('dialog', { name: `Préparer ${currentMonthFr()}` });
  await expect(sheet.getByTestId('previous-month-comment')).toContainText('Noël chez nous');
  await expect(sheet.locator('li[data-line="Électricité"]')).toContainText(
    'Passer à 95 € le mois prochain',
  );
  await expect(sheet.getByTestId('prepare-one-offs')).toContainText('Une seule fois');
  await expect(sheet.getByLabel('Budget de Électricité')).toHaveValue('80,00');
  await sheet.getByLabel('Budget de Électricité').fill('95');
  await sheet.getByRole('button', { name: `Préparer ${currentMonthFr()}` }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await expect(page.getByTestId('month-budget')).toHaveText(/^1\s095,00\s€$/);
  await expect(page.locator('li[data-line="Cadeau"]')).toHaveCount(0);
  await expect(page.getByTestId('month-comment')).toHaveCount(0);

  // The closed month is read-only until its creator unlocks it.
  await page.goto(`/#/month/${previous}`);
  await expect(page.getByTestId('locked')).toContainText('Mois clos');
  await expect(page.getByRole('button', { name: 'Ajouter une ligne' })).toHaveCount(0);
  // A payment can be looked at, not changed.
  await page.locator('li[data-line="Loyer"]').click();
  await page.getByRole('dialog', { name: 'Loyer' }).getByText('Virement').click();
  const payment = page.getByRole('dialog', { name: 'Virement' });
  await expect(payment).toContainText('Ce mois est verrouillé');
  await expect(payment.getByRole('button', { name: 'Modifier le paiement' })).toHaveCount(0);
  await expect(payment.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Déverrouiller', exact: true }).click();
  await page.getByLabel('Motif (facultatif)').fill('Facture oubliée');
  await page.getByRole('button', { name: 'Déverrouiller jusqu’à minuit' }).click();

  await expect(page.getByTestId('unlocked')).toContainText('déverrouillé jusqu’à minuit');
  await expect(page.getByRole('button', { name: 'Ajouter une ligne' })).toBeVisible();
  const history = page.getByTestId('unlocks');
  await history.getByText('Déverrouillages : 1').click();
  await expect(history).toContainText('Alex');
  await expect(history).toContainText('Facture oubliée');

  await page.getByRole('button', { name: 'Reverrouiller' }).click();
  await expect(page.getByTestId('locked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ajouter une ligne' })).toHaveCount(0);
  await expect(page.getByTestId('unlocks')).toContainText('Reverrouillé le');
});
