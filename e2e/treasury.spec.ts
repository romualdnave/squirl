import { expect, test } from '@playwright/test';
import {
  api,
  closedMonth,
  currentMonthFr,
  monthKeyFromNow,
  newHousehold,
  ofMonth,
} from './support';

test.use({ locale: 'fr-FR' });

function amount(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/ /g, '\\s')}\\s*$`);
}

const monthFr = (offset: number) => {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(date);
};
const thisMonth = monthFr(0);
const nextMonth = monthFr(1);
const lastMonth = monthFr(-1);

test('the treasury adds up closed months and moves', async ({ page }) => {
  await newHousehold(page, 'Alex');

  // A closed month: 56,20 under budget, and a weekend paid from the treasury.
  const previous = closedMonth();
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${previous}-01` },
  });
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: { month_id: previousId, label: 'Loyer', kind: 'charge', budget: 1000, position: 0 },
  });
  await api(page, 'payments', {
    method: 'POST',
    admin: true,
    body: { line_id: line.id, amount: 943.8, paid_on: `${previous}-05` },
  });
  const [household] = await api<{ id: string }[]>(page, 'households?select=id');
  const [me] = await api<{ user_id: string }[]>(page, 'household_members?select=user_id');
  await api(page, 'treasury_moves', {
    method: 'POST',
    admin: true,
    body: {
      household_id: household.id,
      created_by: me.user_id,
      direction: 'out',
      label: 'Week-end à la mer',
      amount: 300,
      occurred_on: `${previous}-20`,
    },
  });

  // The closed month's delta is in the treasury; this month's will be carried over on the 6th of the next one.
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
  await expect(card).toContainText(
    new RegExp(`\\+56,20\\s€\\s*reportés d\\S* ?\\S+ le 6 ${lastMonth}`),
  );
  await expect(card).toContainText(
    `Le restant ${ofMonth(thisMonth)} sera reporté le 6 ${nextMonth}`,
  );

  await card.click();
  await expect(page.getByRole('heading', { name: 'Trésorerie', exact: true })).toBeVisible();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('−243,80 €'));
  const history = page.getByTestId('treasury-history');
  await expect(history.locator('li')).toHaveText([
    /Excédent d.*Report · 6 .*\+56,20/,
    /Week-end à la mer.*Retrait · 20 .*Alex.*−300,00/,
  ]);
  // Each bar shows its balance, and is as high as it in proportion.
  // A forecast follows them, depending on the day the test runs.
  const bars = page
    .getByTestId('treasury-bars')
    .locator('[role=listitem]:not([data-testid=treasury-forecast])');
  await expect(bars.locator('.value')).toHaveText([
    amount('0 €'),
    amount('0 €'),
    amount('−300 €'),
    amount('−244 €'),
    amount('−244 €'),
  ]);
  const heights = await bars
    .locator('i')
    .evaluateAll((all) => all.map((bar) => bar.getBoundingClientRect().height));
  expect(heights[4] / heights[2]).toBeCloseTo(243.8 / 300, 1);
  expect(heights[4]).toBeLessThan(heights[2] - 10);
  // A move dated in a closed month can no longer be changed.
  await expect(history.getByRole('button', { name: /Week-end à la mer/ })).toBeDisabled();

  // A deposit, then corrected.
  const add = page.getByRole('button', { name: '+ Ajouter une opération' });
  await add.click();
  let sheet = page.getByRole('dialog', { name: 'Nouvelle opération' });
  await expect(sheet.getByRole('radio', { name: /Retrait/ })).toBeChecked();
  await sheet.getByText('Entrée en trésorerie').click();
  await expect(sheet).toContainText(/Trésorerie : −243,80\s€/);
  await sheet.getByLabel('Libellé').fill('Prime');
  await sheet.getByLabel('Montant').fill('500');
  await sheet.getByRole('button', { name: /^Apporter 500,00\s€$/ }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('256,20 €'));

  await history.getByRole('button', { name: /Prime/ }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier l’opération' });
  await sheet.getByLabel('Montant').fill('450');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('206,20 €'));

  // Entered the wrong way: its kind can be changed, and back.
  for (const [hint, balance] of [
    ['Sortie de la trésorerie', '−693,80 €'],
    ['Entrée en trésorerie', '206,20 €'],
  ]) {
    await history.getByRole('button', { name: /Prime/ }).click();
    await sheet.getByText(hint).click();
    await sheet.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(page.getByTestId('treasury-balance')).toHaveText(amount(balance));
  }

  // No new move in a closed month.
  await add.click();
  sheet = page.getByRole('dialog', { name: 'Nouvelle opération' });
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
  await expect(page.getByTestId('month-budget')).toHaveText(amount('1 000,00 €'));
  await page.goto(`/#/month/${previous}`);
  await expect(page.getByTestId('month-treasury')).toContainText(/Week-end à la mer.*−300,00/);
  await expect(page.getByTestId('month-delta')).toHaveText(amount('56,20 €'));
  await expect(page.getByText(`Reporté en trésorerie le 6 ${lastMonth}.`)).toBeVisible();

  // Deleting the deposit brings the balance back.
  await page.goto('/#/treasury');
  await history.getByRole('button', { name: /Prime/ }).click();
  sheet = page.getByRole('dialog', { name: 'Modifier l’opération' });
  await sheet.getByRole('button', { name: 'Supprimer' }).click();
  await sheet.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(page.getByTestId('treasury-balance')).toHaveText(amount('−243,80 €'));
});

test('the treasury shows its latest entries, and all of them in its history', async ({ page }) => {
  await newHousehold(page, 'Alex');
  const [household] = await api<{ id: string }[]>(page, 'households?select=id');
  const [me] = await api<{ user_id: string }[]>(page, 'household_members?select=user_id');
  const add = (count: number, from = 0) =>
    api(page, 'treasury_moves', {
      method: 'POST',
      admin: true,
      body: Array.from({ length: count }, (_, i) => ({
        household_id: household.id,
        created_by: me.user_id,
        direction: 'in',
        label: `Prime ${from + i + 1}`,
        amount: 10,
        occurred_on: `${monthKeyFromNow(-from - i)}-01`,
      })),
    });
  const entries = page.getByTestId('treasury-history').locator('li');
  const count = page.getByTestId('history-count');

  // Three entries: all of them show.
  await add(3);
  await page.goto('/#/treasury');
  await expect(entries).toHaveCount(3);
  await expect(page.getByTestId('treasury-all')).toHaveCount(0);

  // Eight: the latest three, then the way to the others.
  await add(5, 3);
  await page.reload();
  await expect(entries).toHaveText([/Prime 1/, /Prime 2/, /Prime 3/]);
  const oldest = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(`${monthKeyFromNow(-7)}-15T12:00`),
  );
  await expect(page.getByTestId('treasury-all')).toContainText(`8 opérations, depuis ${oldest}`);
  await page.getByTestId('treasury-all').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Historique');
  await expect(count).toHaveText('8 opérations');
  await expect(entries).toHaveCount(8);
  await expect(entries.first()).toContainText('Prime 1');

  // Oldest first, then a search by label and by month.
  await page.getByRole('button', { name: /Plus récents en haut/ }).click();
  await expect(entries.first()).toContainText('Prime 8');
  const search = page.getByRole('searchbox', { name: 'Rechercher une opération' });
  await search.fill('prime 5');
  await expect(count).toHaveText('1 opération sur 8');
  await expect(entries).toHaveText([/Prime 5/]);
  await search.fill(oldest.normalize('NFD').replace(/\p{M}/gu, ''));
  await expect(entries).toHaveText([/Prime 8/]);
  await search.fill('vacances');
  await expect(page.getByTestId('history-none')).toContainText(
    'Aucune opération pour « vacances »',
  );
  await page.getByTestId('history-none').getByRole('button').click();
  await expect(count).toHaveText('8 opérations');

  // An entry of the current month is edited from here.
  await entries.getByRole('button', { name: /Prime 1/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Modifier l’opération' });
  await expect(sheet).toContainText(/Trésorerie : 80,00\s€/);
  await sheet.getByLabel('Montant').fill('25');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(entries.last()).toContainText('+25,00');

  // Opening the app on the history keeps its place for the search: nothing moves.
  const firstCard = async () => (await page.locator('.card.rows').first().boundingBox())!.y;
  const loaded = await firstCard();
  await page.route('**/rest/v1/**', () => {});
  await page.reload();
  await expect(page.getByTestId('skeleton')).toBeVisible();
  await expect(page.getByPlaceholder('Libellé, mois ou année')).toBeVisible();
  expect(Math.abs((await firstCard()) - loaded)).toBeLessThanOrEqual(1);
});

test('from the 20th, a dashed bar forecasts the treasury', async ({ page }) => {
  // The device is in last month: always past, so the session never expires.
  const key = monthKeyFromNow(-1);
  const [year, month] = key.split('-').map(Number);
  await page.clock.setFixedTime(new Date(year, month - 1, 19, 12));
  // The database's own clock may have closed that month already.
  await page.route('**/rest/v1/month_summaries?*', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const open = (row: object) => ({ ...row, closed: false, locked: false });
    await route.fulfill({ response, json: Array.isArray(body) ? body.map(open) : open(body) });
  });
  await newHousehold(page, 'Alex');
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  const [household] = await api<{ id: string }[]>(page, 'households?select=id');
  const [me] = await api<{ user_id: string }[]>(page, 'household_members?select=user_id');
  const lines = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: [
      { month_id: monthId, label: 'Nounou', kind: 'charge', budget: 380, position: 0 },
      { month_id: monthId, label: 'Sorties', kind: 'envelope', budget: 120, position: 1 },
    ],
  });
  await api(page, 'payments', {
    method: 'POST',
    admin: true,
    body: { line_id: lines[1].id, amount: 180, paid_on: `${key}-05` },
  });
  await api(page, 'treasury_moves', {
    method: 'POST',
    admin: true,
    body: {
      household_id: household.id,
      created_by: me.user_id,
      direction: 'in',
      label: 'Prime',
      amount: 50,
      occurred_on: `${key}-10`,
    },
  });

  const bars = page.getByTestId('treasury-bars').getByRole('listitem');
  const forecast = page.getByTestId('treasury-forecast');
  await page.goto('/#/treasury');
  await expect(bars).toHaveCount(5);
  await expect(page.getByTestId('treasury-forecast-note')).toHaveCount(0);

  // 50 in the treasury, 60 over budget; the nanny, still to pay, does not count.
  await page.clock.setFixedTime(new Date(year, month - 1, 20, 12));
  await page.reload();
  await expect(bars).toHaveCount(6);
  await expect(forecast.locator('.value')).toHaveText(amount('−10 €'));
  await expect(forecast.locator('i')).toHaveCSS('border-style', 'dashed');
  await expect(page.getByTestId('treasury-forecast-note')).toContainText(
    `une fois ${lastMonth} reporté, le 6 ${thisMonth}`,
  );

  // Nothing moves between the placeholders and the loaded screen.
  const label = page.getByText('Dernières opérations');
  const loaded = (await label.boundingBox())!.y;
  await page.route('**/rest/v1/**', () => {});
  await page.reload();
  await expect(page.getByTestId('skeleton')).toBeVisible();
  expect(Math.abs((await label.boundingBox())!.y - loaded)).toBeLessThanOrEqual(1);
});
