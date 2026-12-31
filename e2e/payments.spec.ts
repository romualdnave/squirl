import { Page, expect, test } from '@playwright/test';
import { currentMonthFr, kinds, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

function amount(text: string): RegExp {
  return new RegExp(`^${text.replace(/ /g, '\\s')}$`);
}

function row(page: Page, label: string) {
  return page.locator(`li[data-line="${label}"]`).first();
}

async function addLine(page: Page, label: string, kind: string, budget: string) {
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill(label);
  await sheet.getByLabel('Type').selectOption(kinds[kind]);
  await sheet.getByLabel('Budget').fill(budget);
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sheet).toHaveCount(0);
}

async function pay(page: Page, sheetName: string, label: string, value: string, refund = false) {
  const sheet = page.getByRole('dialog', { name: sheetName });
  if (refund) {
    await sheet.getByRole('button', { name: 'Remboursement', exact: true }).click();
    await expect(sheet.getByText('De l’argent sans lien avec une ligne')).toBeVisible();
  }
  await sheet.getByRole('textbox', { name: 'Libellé' }).fill(label);
  await sheet.getByRole('textbox', { name: 'Montant' }).fill(value);
  await sheet
    .getByRole('button', { name: refund ? 'Ajouter le remboursement' : 'Ajouter le paiement' })
    .click();
  await expect(sheet.getByTestId('payments')).toContainText(label);
}

/** Any line but an envelope: a payment is added on its own view. */
async function payOnOwnView(page: Page, line: string, label: string, value: string) {
  const sheet = page.getByRole('dialog', { name: line });
  await sheet
    .getByRole('button', { name: /^(Saisir plusieurs paiements|\+ Ajouter un paiement)$/ })
    .click();
  const form = page.getByRole('dialog', { name: 'Ajouter un paiement' });
  await form.getByLabel('Libellé').fill(label);
  await form.getByLabel('Montant').fill(value);
  await form.getByRole('button', { name: 'Ajouter le paiement' }).click();
  await expect(sheet.getByTestId('payments')).toContainText(label);
}

test('payments, refunds, income and the month comment', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, 'Courses', 'Enveloppe', '400');
  await addLine(page, 'Électricité', 'Charge', '80');
  await addLine(page, 'Prêts', 'Charge', '0');

  // An envelope fills up with expenses; a refund lowers what it paid.
  await row(page, 'Courses').click();
  let sheet = page.getByRole('dialog', { name: 'Courses' });
  await expect(sheet.getByText('Aucun paiement pour l’instant.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Marquer payé/ })).toHaveCount(0);
  await pay(page, 'Courses', 'Drive', '145,20');
  await pay(page, 'Courses', 'Marché', '31,50');
  await pay(page, 'Courses', 'Supermarché', '90+6,20');
  await pay(page, 'Courses', 'Article retourné', '10,50', true);
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('262,40 €'));
  await expect(sheet.getByTestId('line-left')).toHaveText(amount('137,60 €'));
  const refund = sheet.getByTestId('payments').locator('li', { hasText: 'Article retourné' });
  await expect(refund).toContainText('Remboursement');
  await expect(refund).toContainText(/−10,50/);

  await sheet
    .getByTestId('payments')
    .locator('li', { hasText: /Marché/ })
    .click();
  const payment = page.getByRole('dialog', { name: 'Marché' });
  await expect(payment.getByTestId('payment-amount')).toContainText(/31,50\s€/);
  await payment.getByRole('button', { name: 'Supprimer' }).click();
  await payment.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('230,90 €'));
  await expect(sheet.getByTestId('payments').locator('li')).toHaveCount(3);

  // A wrong amount is refused.
  await sheet.getByRole('textbox', { name: 'Montant' }).fill('abc');
  await sheet.getByRole('button', { name: 'Ajouter le paiement' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Montant invalide.');
  await page.keyboard.press('Escape');
  await expect(row(page, 'Courses')).toContainText('3 paiements');

  // A charge is paid in one touch.
  await row(page, 'Électricité').click();
  sheet = page.getByRole('dialog', { name: 'Électricité' });
  await sheet.getByRole('button', { name: 'Marquer payé · 80,00 €' }).click();
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('80,00 €'));
  await expect(sheet.getByRole('button', { name: /Marquer payé/ })).toHaveCount(0);
  await expect(sheet.getByTestId('line-settled')).toHaveText(/Payé/);
  await page.keyboard.press('Escape');
  await expect(row(page, 'Électricité')).toContainText('Payé');

  // A line with items: one item is paid on its own, the others all at once.
  await row(page, 'Prêts').click();
  await page
    .getByRole('dialog', { name: 'Prêts' })
    .getByRole('button', { name: 'Modifier la ligne' })
    .click();
  for (const [from, label, budget] of [
    ['Modifier la ligne', 'Prêt principal', '870'],
    ['Prêts', 'Assurance', '22'],
  ]) {
    await page
      .getByRole('dialog', { name: from })
      .getByRole('button', { name: '+ Ajouter un poste' })
      .click();
    sheet = page.getByRole('dialog', { name: 'Nouveau poste' });
    await sheet.getByLabel('Libellé').fill(label);
    await sheet.getByLabel('Budget').fill(budget);
    await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
  }
  sheet = page.getByRole('dialog', { name: 'Prêts' });
  await expect(sheet.getByRole('button', { name: 'Tout marquer payé · 892,00 €' })).toBeVisible();
  await sheet.locator('li', { hasText: 'Assurance' }).click();
  await payOnOwnView(page, 'Assurance', 'Échéance', '38,40');
  await page
    .getByRole('dialog', { name: 'Assurance' })
    .getByRole('button', { name: '‹ Prêts' })
    .click();
  sheet = page.getByRole('dialog', { name: 'Prêts' });
  await sheet.getByRole('button', { name: 'Tout marquer payé · 870,00 €' }).click();
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('908,40 €'));
  await expect(sheet.getByRole('button', { name: /Tout marquer payé/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // 230,90 + 80 + 908,40
  await expect(page.getByTestId('month-paid')).toHaveText(amount('1 219,30 €'));

  // An income lowers what the month paid, without touching any line.
  await page.getByRole('button', { name: '+ Ajouter une rentrée' }).click();
  sheet = page.getByRole('dialog', { name: 'Nouvelle rentrée' });
  await sheet.getByLabel('Libellé').fill('Remboursement mutuelle');
  await sheet.getByLabel('Montant').fill('45');
  await expect(sheet.getByLabel('Date')).not.toHaveValue('');
  await sheet.getByRole('button', { name: 'Ajouter la rentrée' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('month-paid')).toHaveText(amount('1 174,30 €'));
  await expect(page.getByTestId('month-stats')).toContainText(/dont rentrées −45,00\s€/);

  await page.locator('li[data-receipt="Remboursement mutuelle"]').getByRole('button').click();
  sheet = page.getByRole('dialog', { name: 'Modifier la rentrée' });
  await expect(sheet.getByLabel('Montant')).toHaveValue('45,00');
  await sheet.getByLabel('Montant').fill('35');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  const sum = page.getByTestId('paid-sum');
  await expect(sum).toContainText(/Payé des lignes\s*1\s219,30\s€/);
  await expect(sum).toContainText(/Rentrées\s*−35,00\s€/);
  await expect(sum).toContainText(/Payé du mois\s*1\s184,30\s€/);
  await expect(page.getByTestId('month-delta')).toHaveText(amount('187,70 €'));

  // The month comment.
  await page.getByRole('button', { name: '+ Ajouter un commentaire du mois' }).click();
  await page.getByLabel('Commentaire du mois').fill('Noël chez nous : courses en hausse.');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('month-comment')).toContainText('Noël chez nous');

  // Everything is still there after a reload.
  await page.reload();
  await expect(page.getByTestId('month-paid')).toHaveText(amount('1 184,30 €'));
  await expect(page.getByTestId('month-comment')).toContainText('Noël chez nous');
  await expect(row(page, 'Prêts')).toContainText('2 postes');

  // Deleting the income brings the month back to what the lines paid.
  await page.locator('li[data-receipt="Remboursement mutuelle"]').getByRole('button').click();
  sheet = page.getByRole('dialog', { name: 'Modifier la rentrée' });
  await sheet.getByRole('button', { name: 'Supprimer' }).click();
  await sheet.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(page.getByTestId('month-paid')).toHaveText(amount('1 219,30 €'));
  await expect(page.getByTestId('paid-sum')).toHaveCount(0);
});

test('a payment entered later carries the date it was paid on', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, 'Courses', 'Enveloppe', '400');
  await row(page, 'Courses').click();
  const sheet = page.getByRole('dialog', { name: 'Courses' });
  const rows = sheet.getByTestId('payments').locator('li');

  await pay(page, 'Courses', 'Drive', '20');
  // Last month's 13th is before today, whatever the day the test runs.
  const now = new Date();
  const paid = new Date(now.getFullYear(), now.getMonth() - 1, 13);
  const date = `${paid.getFullYear()}-${String(paid.getMonth() + 1).padStart(2, '0')}-13`;
  await sheet.getByLabel('Date du paiement').fill(date);
  await expect(sheet.getByTestId('payment-date')).toHaveText(/^13 /);
  await pay(page, 'Courses', 'Boulangerie', '5,13');
  await expect(rows.nth(0)).toContainText('Drive');
  await expect(rows.nth(1)).toContainText('Boulangerie');
  await expect(rows.nth(1).locator('.date')).toContainText('13');
  // The next entry is dated today again.
  await expect(sheet.getByLabel('Date du paiement')).not.toHaveValue(date);
});

test('a payment is shown, then corrected', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, 'Courses', 'Enveloppe', '400');
  await row(page, 'Courses').click();
  const sheet = page.getByRole('dialog', { name: 'Courses' });
  const rows = sheet.getByTestId('payments').locator('li');
  await pay(page, 'Courses', 'Drive', '20');
  await pay(page, 'Courses', 'Boulangerie', '5,31');

  await rows.filter({ hasText: 'Boulangerie' }).click();
  await page
    .getByRole('dialog', { name: 'Boulangerie' })
    .getByRole('button', { name: 'Modifier le paiement' })
    .click();
  const form = page.getByRole('dialog', { name: 'Modifier le paiement' });
  await expect(form.getByLabel('Montant')).toHaveValue('5,31');
  await form.getByLabel('Montant').fill('5,13');
  // Last month's 13th: outside the month of the budget, so with a reminder.
  const now = new Date();
  const paid = new Date(now.getFullYear(), now.getMonth() - 1, 13);
  await form
    .getByLabel('Date')
    .fill(`${paid.getFullYear()}-${String(paid.getMonth() + 1).padStart(2, '0')}-13`);
  await expect(form.getByText('n’est pas dans le mois du budget')).toBeVisible();
  await form.getByRole('button', { name: 'Enregistrer' }).click();

  // Back on the line, sorted by date, with the new amount counted.
  await expect(rows.nth(1)).toContainText('Boulangerie');
  await expect(rows.nth(1).locator('.date')).toContainText('13');
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('25,13 €'));
});

test('a line is declared paid below its budget, then opened again', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, 'Nounou', 'Charge', '545');
  await addLine(page, 'Électricité', 'Charge', '80');
  const todo = page.getByRole('button', { name: /^À payer/ });
  await expect(todo).toContainText('2');

  // Another amount, in one touch.
  await row(page, 'Électricité').click();
  const power = page.getByRole('dialog', { name: 'Électricité' });
  await power.getByLabel('Montant payé').fill('72,50');
  await expect(power.getByText(/^\s*7,50\s€ non dépensés/)).toBeVisible();
  await power.getByRole('button', { name: 'Marquer payé · 72,50 €' }).click();
  await expect(power.getByTestId('line-settled')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(todo).toContainText('1');

  // Several payments: the view to add one goes back without losing the amount.
  await row(page, 'Nounou').click();
  const sheet = page.getByRole('dialog', { name: 'Nounou' });
  await sheet.getByLabel('Montant payé').fill('500');
  await sheet.getByRole('button', { name: 'Saisir plusieurs paiements' }).click();
  await page
    .getByRole('dialog', { name: 'Ajouter un paiement' })
    .getByRole('button', { name: '‹ Nounou' })
    .click();
  await expect(sheet.getByLabel('Montant payé')).toHaveValue('500');
  await payOnOwnView(page, 'Nounou', 'Nounou décembre', '480');
  await payOnOwnView(page, 'Nounou', 'Avance', '40');
  await expect(sheet.getByTestId('line-settled')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Marquer payé' }).click();
  await expect(sheet.getByTestId('line-settled')).toHaveText(/Payé/);
  await expect(sheet.getByTestId('line-paid')).toHaveText(amount('520,00 €'));
  await expect(sheet.getByText('Non dépensé', { exact: true })).toBeVisible();
  await expect(sheet.getByTestId('payments').locator('li')).toHaveCount(2);

  await page.keyboard.press('Escape');
  await expect(row(page, 'Nounou')).toContainText(/520,00\s€\s*\/\s*545,00\s€/);
  await expect(row(page, 'Nounou')).toContainText('Payé');
  await expect(todo).toContainText('0');
  await expect(page.getByTestId('month-delta')).toHaveText(amount('32,50 €'));

  // Still there after a reload, and it can be opened again.
  await page.reload();
  await row(page, 'Nounou').click();
  await sheet.getByRole('button', { name: 'Rouvrir' }).click();
  await expect(sheet.getByRole('button', { name: 'Marquer payé' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(todo).toContainText('1');
});
