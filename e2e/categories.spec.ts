import { Page, expect, test } from '@playwright/test';
import { api, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

function names(page: Page) {
  return page.getByTestId('categories').locator('li b');
}

test('categories are added, reordered, renamed and deleted, warning about past months', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');

  // Last month with two lines in "Enfant", then this month: last month is locked.
  const categories = await api<{ id: string; name: string }[]>(page, 'categories?select=id,name');
  const kids = categories.find((c) => c.name === 'Enfant')!.id;
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow(-1)}-01` },
  });
  await api(page, 'lines', {
    method: 'POST',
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

  // From the profile.
  await page.getByTestId('profile-link').click();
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

  // The month groups its lines accordingly, and links back to the categories.
  await page.goto(`/#/month/${monthKeyFromNow(-1)}`);
  await expect(page.locator('.group h3').first()).toContainText('Vie courante');
  await page.getByRole('link', { name: 'Organiser les catégories' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Catégories');
  await page.getByRole('link', { name: 'Retour au mois' }).click();
  await expect(page).toHaveURL(new RegExp(`/month/${monthKeyFromNow(-1)}$`));
});
