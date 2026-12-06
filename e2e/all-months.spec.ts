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
  await expect(page.getByTestId('profile-back')).toHaveText(/Tous les mois/);
  await page.getByTestId('profile-back').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les mois');

  // A month opened from it leads back to it, even after its split screen.
  await past.click();
  await expect(page.getByTestId('locked')).toContainText('Mois clos');
  await page.getByRole('link', { name: 'Répartition' }).click();
  await page.locator('a.back').click();
  await expect(page.getByTestId('month-back')).toHaveText(/Tous les mois/);
  await page.getByTestId('month-back').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tous les mois');

  // "Foyer" leads back home, and a month opened from there leads back home.
  await page.getByRole('link', { name: 'Foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
  await page.getByTestId('current-month').click();
  await expect(page.getByTestId('month-back')).toHaveText(/Foyer/);
  await page.getByTestId('month-back').click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
});
