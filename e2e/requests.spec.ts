import { Page, expect, test } from '@playwright/test';
import { api, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

const card = (page: Page, name: string) => page.locator(`[data-member="${name}"]`);

/** A month with a 2 160 € budget and Alex's income only. */
async function month(page: Page, key: string): Promise<{ monthId: string; sam: string }> {
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  const members = await api<{ user_id: string; display_name: string }[]>(
    page,
    'household_members?select=user_id,display_name',
  );
  const id = (name: string) => members.find((m) => m.display_name === name)!.user_id;
  await api(page, 'lines', {
    method: 'POST',
    body: { month_id: monthId, label: 'Loyer', kind: 'charge', budget: 2160, position: 0 },
  });
  await api(page, 'month_members', {
    method: 'POST',
    body: { month_id: monthId, user_id: id('Alex'), income: 2750 },
  });
  return { monthId, sam: id('Sam') };
}

test('the other member is asked for their income, then their share, once a day', async ({
  page,
  browser,
}) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  // Two months ahead: both requests are open whatever today's date.
  const key = monthKeyFromNow(2);
  const { monthId, sam } = await month(page, key);

  await page.goto(`/#/month/${key}/split`);
  await expect(card(page, 'Alex').getByTestId('request')).toHaveCount(0);
  const request = card(page, 'Sam').getByTestId('request');
  await request.getByRole('button', { name: 'Demander son revenu' }).click();
  await expect(request.getByTestId('requested')).toHaveText(
    /^\s*Demandé aujourd’hui à \d{2}:\d{2}\s*$/,
  );
  expect(await api(page, `push_requests?select=kind,to_user`)).toEqual([
    { kind: 'income', to_user: sam },
  ]);
  await page.reload();
  await expect(request.getByTestId('requested')).toBeVisible();
  await expect(request.getByRole('button')).toHaveCount(0);

  // Sam's income is entered: the split is complete, Sam's share is unpaid.
  await api(page, 'month_members', {
    method: 'POST',
    admin: true,
    body: { month_id: monthId, user_id: sam, income: 2250 },
  });
  await page.reload();
  await expect(card(page, 'Sam').getByTestId('share')).toHaveText(/972,00\s€/);
  await request.getByRole('button', { name: 'Demander son versement' }).click();
  await expect(request.getByTestId('requested')).toHaveText(/Demandé aujourd’hui à/);

  // Once the share is paid, there is nothing left to ask.
  await card(page, 'Sam').getByRole('button', { name: 'Marquer sa part versée' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmer' }).click();
  await expect(card(page, 'Sam').getByTestId('share-status')).toHaveAttribute('data-state', 'paid');
  await expect(request).toHaveCount(0);
});

test('nothing to ask once the month has started', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  const key = monthKeyFromNow();
  await month(page, key);

  await page.goto(`/#/month/${key}/split`);
  await expect(card(page, 'Sam').getByTestId('share')).toBeVisible();
  await expect(page.getByTestId('request')).toHaveCount(0);
});
