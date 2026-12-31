import { expect, test } from '@playwright/test';
import { api, currentMonthFr, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('every budget is checked before a month is created, and one-off lines can be taken back', async ({
  page,
}) => {
  // The device is on the 20th of last month: the month to prepare has not begun.
  const [year, month] = monthKeyFromNow(-1).split('-').map(Number);
  await page.clock.setFixedTime(new Date(year, month - 1, 20, 12));
  await newHousehold(page, 'Noa');
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${monthKeyFromNow(-1)}-01` },
  });
  const categories = await api<{ id: string; name: string }[]>(page, 'categories?select=id,name');
  const id = Object.fromEntries(['loan', 'trip'].map((name) => [name, crypto.randomUUID()]));
  const line = (label: string, budget: number, extra: object = {}) => ({
    id: crypto.randomUUID(),
    month_id: previousId,
    parent_id: null,
    category_id: null,
    label,
    kind: 'charge',
    budget,
    position: 0,
    recurring: true,
    comment: null,
    ...extra,
  });
  await api(page, 'lines', {
    method: 'POST',
    admin: true,
    body: [
      line('Prêt immobilier', 0, { id: id['loan'], category_id: categories[0].id }),
      line('Internet', 29.99, { category_id: categories[1].id, position: 1 }),
      line('Téléphones', 25, { category_id: categories[1].id, position: 2 }),
      line('Courses', 400, { position: 3, comment: 'Repas de fête' }),
      line('Cadeaux', 150, { position: 4, recurring: false }),
      line('Voyage', 0, { id: id['trip'], position: 5, recurring: false }),
    ],
  });
  await api(page, 'lines', {
    method: 'POST',
    admin: true,
    body: [
      line('Capital', 600, { parent_id: id['loan'] }),
      line('Assurance', 40, { parent_id: id['loan'], position: 1 }),
      line('Train', 90, { parent_id: id['trip'] }),
      line('Hôtel', 210, { parent_id: id['trip'], position: 1 }),
    ],
  });

  await page.reload();
  await page.getByRole('button', { name: `Préparer ${currentMonthFr()}` }).click();
  const sheet = page.getByRole('dialog', { name: `Préparer ${currentMonthFr()}` });
  const total = sheet.getByTestId('prepare-total');
  const commented = sheet.getByTestId('prepare-commented');
  const others = sheet.getByTestId('prepare-others');
  const oneOffs = sheet.getByTestId('prepare-one-offs');

  // 1 544,99 last month, one-off lines included; 1 094,99 without them.
  await expect(total).toContainText(/1\s094,99\s€/);
  await expect(total).toContainText(/450,00\s€ de moins/);
  await expect(commented).toContainText('Repas de fête');
  await expect(others.getByRole('textbox')).toHaveCount(0);

  // The other lines are under their category, sub-lines included.
  const [loans, bills] = [0, 1].map((i) =>
    others.getByRole('button', { name: categories[i].name }),
  );
  await expect(loans).toContainText('2 lignes');
  await loans.click();
  await expect(others.locator('li[data-line="Assurance"]')).toContainText('Prêt immobilier ›');
  await sheet.getByLabel('Budget de Assurance').fill('38');
  await expect(sheet.getByRole('img', { name: /^Baisse de 2,00\s€$/ })).toBeVisible();
  await bills.click();
  await sheet.getByLabel('Budget de Internet').fill('34,99');
  await expect(sheet.getByRole('img', { name: /^Hausse de 5,00\s€$/ })).toBeVisible();
  await expect(others.locator('li[data-line="Internet"]')).toContainText(/29,99\s€/);
  await expect(bills).toContainText('1 modifiée');
  await expect(total).toContainText(/1\s097,99\s€/);

  // One-off lines: left out, taken back with their budget, or left out again.
  const gifts = oneOffs.locator('li[data-line="Cadeaux"]');
  await expect(gifts).toContainText(/150,00\s€ en/);
  await gifts.getByRole('button', { name: 'Reprendre Cadeaux', exact: true }).click();
  await sheet.getByLabel('Budget de Cadeaux').fill('80');
  await expect(total).toContainText(/1\s177,99\s€/);
  await gifts.getByRole('button', { name: 'Ne pas reprendre Cadeaux' }).click();
  await expect(total).toContainText(/1\s097,99\s€/);
  await oneOffs.getByRole('button', { name: 'Reprendre Voyage', exact: true }).click();
  await sheet.getByLabel('Budget de Hôtel').fill('200');
  await expect(total).toContainText(/1\s387,99\s€/);

  // The total and the button stay in sight, whatever the scroll.
  const confirm = sheet.getByRole('button', { name: `Préparer ${currentMonthFr()}` });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await expect(total).toBeInViewport({ ratio: 1 });

  // An amount that is not valid opens its category again, and creates nothing.
  await sheet.getByLabel('Budget de Internet').fill('abc');
  await bills.click();
  await confirm.click();
  await expect(sheet.getByRole('alert')).toHaveText('Montant invalide.');
  await expect(sheet.getByLabel('Budget de Internet')).toBeFocused();
  await sheet.getByLabel('Budget de Internet').fill('34,99');
  await expect(sheet.getByRole('alert')).toHaveCount(0);
  await confirm.click();

  // The month shows what changed until it begins.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(currentMonthFr(true));
  await expect(page.getByTestId('month-budget')).toHaveText(/^1\s387,99\s€$/);
  const row = (label: string) => page.locator(`li[data-line="${label}"]`);
  await expect(row('Internet').getByRole('img', { name: /^Hausse de 5,00\s€$/ })).toBeVisible();
  await expect(row('Prêt immobilier').getByRole('img', { name: /^Baisse de 2,00/ })).toBeVisible();
  await expect(row('Voyage').getByRole('img', { name: /^Baisse de 10,00/ })).toBeVisible();
  await expect(row('Téléphones').getByRole('img')).toHaveCount(0);
  await expect(row('Cadeaux')).toHaveCount(0);

  await page.clock.setFixedTime(new Date());
  await page.reload();
  await expect(row('Internet')).toBeVisible();
  await expect(page.getByRole('img', { name: /^(Hausse|Baisse)/ })).toHaveCount(0);

  // The line taken back is still a one-off.
  const [trip] = await api<{ recurring: boolean }[]>(
    page,
    'lines?label=eq.Voyage&order=created_at.desc&limit=1&select=recurring',
  );
  expect(trip.recurring).toBe(false);
});
