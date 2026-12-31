import { Page, expect, test } from '@playwright/test';
import { api, closedMonth, currentMonthFr, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

function amount(text: string): RegExp {
  return new RegExp(`^${text.replace(/ /g, '\\s')}$`);
}

async function member(page: Page, name: string) {
  return page.locator(`[data-member="${name}"]`);
}

test('the budget is split by income, in halves or by hand', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  const sam = await joinAs(page, browser, 'Sam');
  await page.reload();
  await expect(page.getByTestId('household-name')).toBeVisible();

  // A closed month, prepared before this one, has both incomes.
  const previous = closedMonth();
  const previousId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${previous}-01` },
  });
  const members = await api<{ user_id: string; display_name: string }[]>(
    page,
    'household_members?select=user_id,display_name',
  );
  const id = (name: string) => members.find((m) => m.display_name === name)!.user_id;
  await api(page, 'month_members', {
    method: 'POST',
    admin: true,
    body: [
      { month_id: previousId, user_id: id('Alex'), income: 2400 },
      { month_id: previousId, user_id: id('Sam'), income: 1800 },
    ],
  });

  await page.reload();
  await page.getByRole('button', { name: `+ Préparer ${currentMonthFr()}` }).click();
  await page
    .getByRole('dialog', { name: `Préparer ${currentMonthFr()}` })
    .getByRole('button', { name: `Préparer ${currentMonthFr()}` })
    .click();
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await sheet.getByLabel('Libellé').fill('Loyer');
  await sheet.getByLabel('Budget').fill('2589');
  await sheet.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(sheet).toHaveCount(0);

  await page.getByRole('link', { name: 'Répartition' }).click();
  await expect(page.getByRole('heading', { name: 'Répartition' })).toBeVisible();
  await expect(page.getByTestId('split-budget')).toContainText(/2\s589,00\s€/);
  await expect(page.getByRole('button', { name: 'Prorata' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByTestId('split-incomplete')).toBeVisible();

  await expect(page.getByText('Revenus saisis chaque mois.')).toBeVisible();

  // Incomes: typed for Alex, taken from the previous month for Sam, then corrected.
  const alex = await member(page, 'Alex');
  const samCard = await member(page, 'Sam');
  await page.getByLabel('Revenu de Alex').fill('2400');
  await page.getByLabel('Revenu de Alex').press('Tab');
  await expect(alex.getByLabel('Revenu de Alex')).toHaveValue('2400,00');
  await samCard.getByRole('button', { name: /^Reprendre le revenu de .* 1\s800,00\s€$/ }).click();
  await expect(page.getByLabel('Revenu de Sam')).toHaveValue('1800,00');
  await page.getByLabel('Revenu de Sam').fill('1850');
  await page.getByLabel('Revenu de Sam').press('Tab');
  await expect(alex.getByTestId('coefficient')).toHaveText(amount('56,47 %'));
  await expect(samCard.getByTestId('coefficient')).toHaveText(amount('43,53 %'));
  await expect(alex.getByTestId('share')).toHaveText(amount('1 462,02 €'));
  await expect(samCard.getByTestId('share')).toHaveText(amount('1 126,98 €'));
  // The coefficient ends where the share does, even on a narrow phone.
  const desktop = page.viewportSize()!;
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const right = async (id: string) => {
      const box = (await alex.getByTestId(id).boundingBox())!;
      return Math.round(box.x + box.width);
    };
    expect(await right('coefficient')).toBe(await right('share'));
  }
  await page.setViewportSize(desktop);

  await page.getByRole('button', { name: '50/50' }).click();
  await expect(alex.getByTestId('coefficient')).toHaveText(amount('50,00 %'));
  await expect(samCard.getByTestId('share')).toHaveText(amount('1 294,50 €'));

  // Incomes play no part here: neither their fields nor their note show.
  await expect(page.getByLabel('Revenu de Alex')).toHaveCount(0);
  await expect(page.getByText('Revenus saisis chaque mois.')).toHaveCount(0);

  await page.getByRole('button', { name: 'Manuel' }).click();
  // Nothing is paid: it applies at once, from the percentage in place.
  await expect(page.getByLabel('Part de Alex en %')).toHaveValue('50,00');
  await expect(samCard.getByTestId('share')).toHaveText(amount('1 294,50 €'));
  await page.getByLabel('Part de Alex en %').fill('60');
  await page.getByLabel('Part de Alex en %').press('Tab');
  await expect(samCard.getByTestId('coefficient')).toHaveText(amount('40,00 %'));
  await expect(alex.getByTestId('share')).toHaveText(amount('1 553,40 €'));
  await expect(samCard.getByTestId('share')).toHaveText(amount('1 035,60 €'));

  // Sam sees the same split, and their payments say who entered them.
  const key = monthKeyFromNow();
  await sam.goto(`/#/month/${key}/split`);
  await expect((await member(sam, 'Sam')).getByTestId('share')).toHaveText(amount('1 035,60 €'));
  await sam.goto(`/#/month/${key}`);
  await sam.locator('li[data-line="Loyer"]').click();
  const loyer = sam.getByRole('dialog', { name: 'Loyer' });
  await loyer.getByRole('button', { name: 'Saisir plusieurs paiements' }).click();
  const payment = sam.getByRole('dialog', { name: 'Ajouter un paiement' });
  await payment.getByLabel('Libellé').fill('Virement');
  await payment.getByLabel('Montant').fill('2589');
  await payment.getByRole('button', { name: 'Ajouter le paiement' }).click();
  await expect(loyer.getByTestId('payments')).toContainText('Saisi par Sam');

  // The closed month's split can be read, not changed.
  await page.goto(`/#/month/${previous}/split`);
  await expect(page.getByLabel('Revenu de Alex')).toHaveValue('2400,00');
  await expect(page.getByLabel('Revenu de Alex')).toBeDisabled();
  await expect(page.getByRole('button', { name: '50/50' })).toBeDisabled();
});
