import { expect, test } from '@playwright/test';
import { api, closedMonth, currentMonthFr, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/** "septembre 2026", as the French interface writes a month in a sentence. */
function inSentence(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1),
  );
}

test('every month is reached from "Tous les mois", under the current month, and leads back to it', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');

  // A closed month 20 € under its budget, and the current month.
  const closed = closedMonth();
  const closedId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${closed}-01` },
  });
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: { month_id: closedId, label: 'Courses', kind: 'envelope', budget: 100, position: 0 },
  });
  await api(page, 'payments', {
    method: 'POST',
    admin: true,
    body: { line_id: line.id, amount: 80, paid_on: `${closed}-10` },
  });
  await api(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow()}-01` },
  });
  await page.reload();

  // On the home: the current month, "Tous les mois" right under it, then the treasury.
  const link = page.getByTestId('all-months-link');
  await expect(link).toContainText('Tous les mois');
  await expect(link).toContainText(`2 mois, depuis ${inSentence(closed)}`);
  const order = await page
    .locator(
      '[data-testid="current-month"], [data-testid="all-months-link"], [data-testid="treasury-card"]',
    )
    .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-testid')));
  expect(order).toEqual(['current-month', 'all-months-link', 'treasury-card']);
  await expect(page.getByText('Autres mois')).toHaveCount(0);

  // The screen lists every month by year, latest first.
  await link.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les mois');
  const years = [...new Set([monthKeyFromNow(), closed].map((key) => key.slice(0, 4)))];
  await expect(page.locator('ul[data-year]')).toHaveCount(years.length);
  await expect(page.locator('ul[data-year]').first()).toHaveAttribute('data-year', years[0]);
  const keys = await page
    .locator('a[data-month]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-month')));
  expect(keys).toEqual([monthKeyFromNow(), closed]);

  const current = page.locator(`a[data-month="${monthKeyFromNow()}"]`);
  await expect(current).toContainText(currentMonthFr(true));
  await expect(current).toContainText('En cours');
  await expect(current).toContainText(/€ payés sur /);
  const past = page.locator(`a[data-month="${closed}"]`);
  await expect(past).toContainText(/20,00\s€ sous le budget/);
  await expect(past.getByLabel('🔒')).toBeVisible();

  // The profile leads back to it, by its name.
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByTestId('back')).toHaveAccessibleName('Retour : Tous les mois');
  await page.getByTestId('back').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les mois');

  // A month opened from it leads back to it, even after its split screen.
  await past.click();
  await expect(page.getByTestId('locked')).toContainText('Mois clos');
  await page.getByRole('link', { name: 'Répartition' }).click();
  await page.getByTestId('back').click();
  await expect(page.getByTestId('back')).toHaveAccessibleName('Retour : Tous les mois');
  await page.getByTestId('back').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les mois');

  // "Foyer" leads back home, and a month opened from there leads back home.
  await page.getByRole('link', { name: 'Foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
  await page.getByTestId('current-month').click();
  await expect(page.getByTestId('back')).toHaveAccessibleName('Retour : Foyer');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
});

test('"Tous les mois" can be searched and reversed, and stays so on the way back from a month', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');
  // Eight months, up to the current one.
  const keys = Array.from({ length: 8 }, (_, i) => monthKeyFromNow(-i));
  for (const key of [...keys].reverse()) {
    await api(page, 'rpc/prepare_month', { method: 'POST', body: { p_month: `${key}-01` } });
  }
  await page.reload();
  await page.getByTestId('all-months-link').click();

  const listed = () =>
    page
      .locator('a[data-month]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-month')));
  const count = page.getByTestId('months-count');
  await expect(count).toHaveText('8 mois');
  expect(await listed()).toEqual(keys);

  // Oldest first, then the only month of that name, typed without accents.
  await page.getByRole('button', { name: /Plus récents en haut/ }).click();
  await expect(page.getByRole('button', { name: /Plus anciens en haut/ })).toBeVisible();
  expect(await listed()).toEqual([...keys].reverse());

  const wanted = keys[3];
  const search = page.getByRole('searchbox', { name: 'Rechercher un mois ou une année' });
  await search.fill(inSentence(wanted).normalize('NFD').replace(/\p{M}/gu, ''));
  await expect(count).toHaveText('1 mois sur 8');
  expect(await listed()).toEqual([wanted]);

  // Kept on the way back from the month.
  await page.locator(`a[data-month="${wanted}"]`).click();
  await page.getByTestId('back').click();
  await expect(count).toHaveText('1 mois sur 8');
  await expect(search).not.toHaveValue('');

  // Nothing found: the search can be cleared, the order stays.
  await search.fill('juin 1999');
  await expect(page.getByTestId('months-none')).toContainText('Aucun mois pour « juin 1999 »');
  await page.getByTestId('months-none').getByRole('button').click();
  await expect(count).toHaveText('8 mois');
  expect(await listed()).toEqual([...keys].reverse());

  // A new visit from the home starts afresh.
  await page.getByRole('link', { name: 'Foyer' }).click();
  await page.getByTestId('all-months-link').click();
  await expect(count).toHaveText('8 mois');
  expect(await listed()).toEqual(keys);

  // Opening the app on the list keeps its place for the search: nothing moves.
  const firstCard = async () => (await page.locator('.card.rows').first().boundingBox())!.y;
  const loaded = await firstCard();
  await page.route('**/rest/v1/**', () => {});
  await page.reload();
  await expect(page.getByTestId('skeleton')).toBeVisible();
  await expect(page.getByPlaceholder('Mois ou année')).toBeVisible();
  expect(Math.abs((await firstCard()) - loaded)).toBeLessThanOrEqual(1);
});
