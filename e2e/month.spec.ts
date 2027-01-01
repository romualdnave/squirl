import { Page, expect, test } from '@playwright/test';
import { currentMonthFr, kinds, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/** Numbers as the French interface prints them, with any kind of space. */
function amount(text: string): RegExp {
  return new RegExp(`^${text.replace(/ /g, '\\s')}$`);
}

async function addLine(
  page: Page,
  line: {
    label: string;
    kind?: string;
    category?: string;
    budget: string;
    yearly?: boolean;
    comment?: string;
  },
) {
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill(line.label);
  if (line.kind) {
    await sheet.getByLabel('Type').selectOption(kinds[line.kind]);
  }
  if (line.category) {
    await sheet.getByLabel('Catégorie').selectOption({ label: line.category });
  }
  await sheet.getByLabel('Budget').fill(line.budget);
  if (line.yearly) {
    await sheet.getByLabel('Montant annuel, divisé par 12').check();
  }
  if (line.comment) {
    await sheet.getByLabel('Commentaire').fill(line.comment);
  }
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sheet).toHaveCount(0);
}

function row(page: Page, label: string) {
  return page.locator(`li[data-line="${label}"]`).first();
}

test('a month is built with lines, sub-lines and comments', async ({ page }) => {
  await newHousehold(page, 'Alex');
  await expect(page.getByText('Aucun mois pour l’instant')).toBeVisible();
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await expect(page.getByText('Aucune ligne pour l’instant')).toBeVisible();

  await addLine(page, { label: 'Échéances de prêts', category: 'Logement', budget: '1050' });
  await addLine(page, {
    label: 'Courses',
    kind: 'Enveloppe',
    category: 'Vie courante',
    budget: '400',
    comment: 'Marché le samedi',
  });
  await addLine(page, {
    label: 'Taxe foncière',
    kind: 'Cagnotte',
    category: 'Logement',
    budget: '1406,5',
    yearly: true,
  });
  await addLine(page, { label: 'Eau', budget: '70,99-16' });

  // 1 050 + 400 + 1 406,50 / 12 + 54,99
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 622,20 €'));
  await expect(page.getByTestId('month-paid')).toHaveText(amount('0,00 €'));
  await expect(page.locator('.group:not(.receipts-block) h3')).toHaveText([
    /Logement\s*1\s167,21/,
    /Vie courante\s*400,00/,
    /Autres\s*54,99/,
  ]);
  await expect(row(page, 'Courses')).toContainText('Enveloppe');
  await expect(row(page, 'Courses')).toContainText('Marché le samedi');
  await expect(row(page, 'Courses')).toContainText('À payer');
  await expect(page.getByRole('button', { name: 'À payer 4' })).toBeVisible();

  // The loans are split into items: the line's budget becomes their sum.
  await row(page, 'Échéances de prêts').getByRole('button').last().click();
  let sheet = page.getByRole('dialog', { name: 'Échéances de prêts' });
  await expect(sheet.getByRole('button', { name: '+ Ajouter un poste' })).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Modifier la ligne' }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier la ligne' });
  await sheet.getByLabel('Commentaire').fill('Deux prêts');
  await sheet.getByRole('button', { name: '+ Ajouter un poste' }).click();
  sheet = page.getByRole('dialog', { name: 'Nouveau poste' });
  await expect(sheet).toContainText('Poste de Échéances de prêts');

  // Going back keeps what was typed and not saved yet.
  await sheet.getByRole('button', { name: '‹ Modifier la ligne' }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier la ligne' });
  await expect(sheet.getByLabel('Commentaire')).toHaveValue('Deux prêts');
  await sheet.getByRole('button', { name: '+ Ajouter un poste' }).click();
  sheet = page.getByRole('dialog', { name: 'Nouveau poste' });
  await sheet.getByLabel('Libellé').fill('Prêt principal');
  await sheet.getByLabel('Budget').fill('870');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();

  // The comment is still to be saved; the budget now comes from the items.
  sheet = page.getByRole('dialog', { name: 'Modifier la ligne' });
  await expect(sheet.getByLabel('Commentaire')).toHaveValue('Deux prêts');
  await expect(sheet).toContainText('Le budget est la somme des postes.');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();

  sheet = page.getByRole('dialog', { name: 'Échéances de prêts' });
  await sheet.getByRole('button', { name: '+ Ajouter un poste' }).click();
  sheet = page.getByRole('dialog', { name: 'Nouveau poste' });
  await sheet.getByLabel('Libellé').fill('Assurances emprunteur');
  await sheet.getByLabel('Budget').fill('22');
  await sheet.getByLabel('Commentaire').fill('Deux contrats');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();

  sheet = page.getByRole('dialog', { name: 'Échéances de prêts' });
  await expect(sheet.getByTestId('line-budget')).toHaveText(amount('892,00 €'));
  await expect(sheet.locator('li')).toHaveText([
    /Prêt principal/,
    /Assurances emprunteur.*Deux contrats/,
  ]);
  await sheet.getByRole('button', { name: 'Fermer' }).click();

  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 464,20 €'));
  await expect(row(page, 'Échéances de prêts')).toContainText('2 postes');
  await page.getByRole('button', { name: 'Afficher les postes' }).click();
  await expect(row(page, 'Prêt principal')).toBeVisible();

  // An item is edited from its own sheet, reached from the line.
  await row(page, 'Prêt principal').click();
  sheet = page.getByRole('dialog', { name: 'Prêt principal' });
  await expect(sheet.getByRole('button', { name: '‹ Échéances de prêts' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Modifier le poste' }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier le poste' });
  await sheet.getByLabel('Budget').fill('880');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog', { name: 'Échéances de prêts' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 474,20 €'));

  // A line is renamed, then another one deleted.
  await row(page, 'Courses').click();
  await page
    .getByRole('dialog', { name: 'Courses' })
    .getByRole('button', { name: 'Modifier la ligne' })
    .click();
  sheet = page.getByRole('dialog', { name: 'Modifier la ligne' });
  await expect(sheet.getByLabel('Budget')).toHaveValue('400,00');
  await sheet.getByLabel('Libellé').fill('Courses et marché');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog', { name: 'Courses et marché' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row(page, 'Courses et marché')).toBeVisible();

  await row(page, 'Eau').click();
  await page
    .getByRole('dialog', { name: 'Eau' })
    .getByRole('button', { name: 'Modifier la ligne' })
    .click();
  sheet = page.getByRole('dialog', { name: 'Modifier la ligne' });
  await sheet.getByRole('button', { name: 'Supprimer' }).click();
  await sheet.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(row(page, 'Eau')).toHaveCount(0);
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 419,21 €'));

  // The household home shows the month.
  await page.getByRole('link', { name: 'Foyer' }).click();
  const card = page.getByTestId('current-month');
  await expect(card).toContainText(currentMonthFr(true));
  await expect(card).toContainText(/payés sur 1\s419,21\s€/);
  await expect(card).toContainText('0 / 3 lignes réglées');
  await expect(card).toContainText('3 à payer');
  await expect(page.getByRole('button', { name: /^\+ (Commencer|Préparer)/ })).toHaveCount(0);
  await expect(page.getByTestId('prepare-next-month')).toHaveCount(
    new Date().getDate() >= 20 ? 1 : 0,
  );
});

test('the next month is prepared, then opened, from the home', async ({ page }) => {
  // The device is on the 19th of last month: always past, so the session never expires.
  const [year, month] = monthKeyFromNow(-1).split('-').map(Number);
  await page.clock.setFixedTime(new Date(year, month - 1, 19, 12));
  await newHousehold(page, 'Lou');
  await page.getByRole('button', { name: /^\+ Commencer/ }).click();
  await expect(page.getByTestId('month-stats')).toBeVisible();
  await page.getByRole('link', { name: 'Foyer' }).click();
  await expect(page.getByTestId('all-months-link')).toBeVisible();
  await expect(page.getByTestId('prepare-next-month')).toHaveCount(0);
  await expect(page.getByTestId('next-month')).toHaveCount(0);

  // From the 20th, the row under the current month prepares the next one.
  await page.clock.setFixedTime(new Date(year, month - 1, 20, 12));
  await page.reload();
  await page.getByRole('button', { name: `Préparer ${currentMonthFr()}` }).click();
  await page
    .getByRole('dialog', { name: `Préparer ${currentMonthFr()}` })
    .getByRole('button', { name: `Préparer ${currentMonthFr()}` })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await addLine(page, { label: 'Loyer', category: 'Logement', budget: '1000' });

  // The same row then opens it, with its budget.
  await page.getByRole('link', { name: 'Foyer' }).click();
  const next = page.getByTestId('next-month');
  await expect(next).toContainText(currentMonthFr(true));
  await expect(next).toContainText(/En préparation · 1\s000,00\s€ prévus/);
  await expect(page.getByTestId('prepare-next-month')).toHaveCount(0);
  const [current, row, all] = await Promise.all(
    ['current-month', 'next-month', 'all-months-link'].map((id) =>
      page.getByTestId(id).boundingBox(),
    ),
  );
  expect(row!.y).toBeCloseTo(current!.y + current!.height, 0);
  expect(all!.y).toBeCloseTo(row!.y + row!.height, 0);

  // Its placeholder keeps its room.
  const top = (await page.getByTestId('treasury-card').boundingBox())!.y;
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/rest/v1/**', async (route) => {
    await released;
    await route.continue();
  });
  await page.goto('about:blank');
  await page.goto('/#/home');
  await expect(page.getByTestId('skeleton')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const waiting = (await page.locator('.card.treasury').boundingBox())!.y;
  expect(Math.abs(waiting - top)).toBeLessThan(3);
  release();

  await next.click();
  await expect(page).toHaveURL(new RegExp(`/month/${monthKeyFromNow()}$`));
});

test('an amount that is not one is refused', async ({ page }) => {
  await newHousehold(page, 'Kim');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill('Essai');
  await sheet.getByLabel('Budget').fill('douze');
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Montant invalide.');
});

test('a category folds during a visit, and filters still show its lines', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, { label: 'Loyer', category: 'Logement', budget: '1000' });
  await addLine(page, {
    label: 'Courses',
    kind: 'Enveloppe',
    category: 'Vie courante',
    budget: '400',
  });

  const housing = page.getByRole('button', { name: /^Logement/ });
  await expect(housing).toHaveAttribute('aria-expanded', 'true');
  await housing.click();
  await expect(housing).toHaveAttribute('aria-expanded', 'false');
  await expect(housing).toHaveText(/1 ligne\s*1\s000,00\s€/);
  await expect(row(page, 'Loyer')).toHaveCount(0);
  await expect(row(page, 'Courses')).toBeVisible();
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 400,00 €'));

  await page.getByRole('button', { name: /^À payer/ }).click();
  await expect(row(page, 'Loyer')).toBeVisible();
  await page.getByRole('button', { name: /^Tout/ }).click();
  await expect(row(page, 'Loyer')).toHaveCount(0);

  // Every category is open again on the next visit.
  await page.getByTestId('back').click();
  await page.getByTestId('current-month').click();
  await expect(row(page, 'Loyer')).toBeVisible();
});

test('what is left is green, black, then red', async ({ page }) => {
  await newHousehold(page, 'Noa');
  await page.getByRole('button', { name: `Commencer ${currentMonthFr()}` }).click();
  await addLine(page, { label: 'Loyer', budget: '100' });
  const left = page.getByTestId('month-delta');
  await expect(left).toHaveText(amount('100,00 €'));
  await expect(left).toHaveCSS('color', 'rgb(31, 94, 58)');
  await row(page, 'Loyer').click();
  const sheet = page.getByRole('dialog', { name: 'Loyer' });
  await sheet.getByRole('button', { name: 'Marquer payé · 100,00 €' }).click();
  await expect(left).toHaveText(amount('0,00 €'));
  await expect(left).toHaveCSS('color', 'rgb(30, 28, 24)');
  await sheet.getByRole('button', { name: '+ Ajouter un paiement' }).click();
  const form = page.getByRole('dialog', { name: 'Ajouter un paiement' });
  await form.getByLabel('Montant').fill('20');
  await form.getByRole('button', { name: 'Ajouter le paiement' }).click();
  await expect(left).toHaveText(amount('−20,00 €'));
  await expect(left).toHaveCSS('color', 'rgb(163, 52, 31)');
});
