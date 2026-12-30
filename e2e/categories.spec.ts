import { Page, expect, test } from '@playwright/test';
import { api, closedMonth, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

function names(page: Page) {
  return page.getByTestId('categories').locator('li b');
}

test('categories are added, reordered, renamed and deleted, warning about past months', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');

  // A closed month with two lines in "Enfant", then this month.
  const categories = await api<{ id: string; name: string }[]>(page, 'categories?select=id,name');
  const kids = categories.find((c) => c.name === 'Enfant')!.id;
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${closedMonth()}-01` },
  });
  await api(page, 'lines', {
    method: 'POST',
    admin: true,
    body: ['Crèche', 'Vêtements'].map((label, position) => ({
      month_id: previousId,
      category_id: kids,
      label,
      kind: 'charge',
      budget: 100,
      position,
      recurring: true,
    })),
  });
  await api(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow(0)}-01` },
  });

  // From the household settings.
  await page.getByTestId('settings-link').click();
  await page.getByTestId('categories-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Catégories');
  await expect(page.getByRole('note').first()).toContainText('modifie aussi les mois passés');
  await expect(names(page)).toHaveText([
    'Logement',
    'Factures & banque',
    'Épargne & cagnottes',
    'Vie courante',
    'Enfant',
  ]);
  await expect(page.locator('li[data-category="Enfant"]')).toContainText('4 lignes');

  // Add, and refuse a name already used.
  await page.getByRole('button', { name: 'Ajouter une catégorie' }).click();
  let sheet = page.getByRole('dialog', { name: 'Nouvelle catégorie' });
  await sheet.getByLabel('Nom').fill('Voiture');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(names(page).last()).toHaveText('Voiture');

  await page.getByRole('button', { name: 'Ajouter une catégorie' }).click();
  sheet = page.getByRole('dialog', { name: 'Nouvelle catégorie' });
  await sheet.getByLabel('Nom').fill(' logement ');
  // Said while typing, before the form is sent.
  await expect(sheet.getByRole('alert')).toHaveText('Une catégorie porte déjà ce nom.');
  await sheet.getByLabel('Nom').fill('Logement 2');
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await sheet.getByLabel('Nom').fill('LOGEMENT');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Une catégorie porte déjà ce nom.');
  await sheet.getByRole('button', { name: 'Fermer' }).click();

  // Reorder, kept after a reload.
  await page.getByRole('button', { name: 'Monter « Voiture »' }).click();
  await expect(names(page).nth(4)).toHaveText('Voiture');
  await page.reload();
  await expect(names(page)).toHaveText([
    'Logement',
    'Factures & banque',
    'Épargne & cagnottes',
    'Vie courante',
    'Voiture',
    'Enfant',
  ]);

  // Rename: the warning counts the months, locked ones included.
  await page.getByRole('button', { name: 'Modifier « Enfant »' }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier « Enfant »' });
  await expect(sheet.getByTestId('rename-warning')).toContainText(
    'Mois concernés : 2 (verrouillés : 1)',
  );
  await sheet.getByLabel('Nom').fill('Enfants');
  await sheet.getByRole('button', { name: 'Renommer dans 2 mois' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(names(page).last()).toHaveText('Enfants');

  // Delete, moving its lines to another category in every month.
  await page.getByRole('button', { name: 'Modifier « Enfants »' }).click();
  await page.getByRole('button', { name: 'Supprimer la catégorie' }).click();
  sheet = page.getByRole('dialog', { name: 'Supprimer « Enfants » ?' });
  await expect(sheet.getByTestId('delete-warning')).toContainText(
    'Lignes concernées : 4, sur 2 mois',
  );
  await sheet.getByLabel('Vie courante').check();
  await sheet.getByRole('button', { name: 'Supprimer et déplacer 4 lignes' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(names(page)).not.toContainText(['Enfants']);
  await expect(page.locator('li[data-category="Vie courante"]')).toContainText('4 lignes');

  // The month groups its lines accordingly.
  await page.goto(`/#/month/${closedMonth()}`);
  await expect(page.locator('.group h3').first()).toContainText('Vie courante');
});

test('each member has their own order of the categories', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  const sam = await joinAs(page, browser, 'Sam');
  const initial = [
    'Logement',
    'Factures & banque',
    'Épargne & cagnottes',
    'Vie courante',
    'Enfant',
  ];

  // A line in the first two categories, to see their order in the month.
  const categories = await api<{ id: string; name: string }[]>(page, 'categories?select=id,name');
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow()}-01` },
  });
  await api(page, 'lines', {
    method: 'POST',
    body: initial.slice(0, 2).map((name, position) => ({
      month_id: monthId,
      category_id: categories.find((c) => c.name === name)!.id,
      label: `Ligne ${name}`,
      kind: 'charge',
      budget: 100,
      position,
      recurring: true,
    })),
  });

  await page.goto('/#/categories');
  await sam.goto('/#/categories');
  await expect(names(page)).toHaveText(initial);
  await expect(names(sam)).toHaveText(initial);

  // Sam moves a category: kept for Sam.
  const samOrder = [initial[1], initial[0], ...initial.slice(2)];
  const saved = sam.waitForResponse((r) => r.url().includes('/rpc/save_category_order'));
  await sam.getByRole('button', { name: 'Monter « Factures & banque »' }).click();
  expect((await saved).ok()).toBe(true);
  await sam.reload();
  await expect(names(sam)).toHaveText(samOrder);

  // A category added by Alex comes last for both; nothing else moved for Alex.
  await page.getByRole('button', { name: 'Ajouter une catégorie' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle catégorie' });
  await sheet.getByLabel('Nom').fill('Voiture');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(names(sam)).toHaveText([...samOrder, 'Voiture']);
  await page.reload();
  await expect(names(page)).toHaveText([...initial, 'Voiture']);

  // The month follows each one's order.
  for (const [member, first] of [
    [page, 'Logement'],
    [sam, 'Factures & banque'],
  ] as const) {
    await member.goto(`/#/month/${monthKeyFromNow()}`);
    await expect(member.locator('.group h3').first()).toContainText(first);
  }
});
