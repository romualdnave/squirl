import { Page, expect, test } from '@playwright/test';
import { api, closedMonth, joinAs, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

/** "4 déc.", as the app shows a date. */
function shortDay(date = new Date()): string {
  const text = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(date);
  return date.getDate() === 1 ? text.replace(/^1(?=\s)/, '1er') : text;
}

const card = (page: Page, name: string) => page.locator(`[data-member="${name}"]`);

/** A month with a 2 160 € budget, split 55/45 by income: 1 188 € and 972 €. */
async function month(page: Page, key: string, admin = false): Promise<{ lineId: string }> {
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  const members = await api<{ user_id: string; display_name: string }[]>(
    page,
    'household_members?select=user_id,display_name',
  );
  const id = (name: string) => members.find((m) => m.display_name === name)!.user_id;
  const [line] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin,
    body: { month_id: monthId, label: 'Loyer', kind: 'charge', budget: 2160, position: 0 },
  });
  await api(page, 'month_members', {
    method: 'POST',
    admin,
    body: [
      { month_id: monthId, user_id: id('Alex'), income: 2750 },
      { month_id: monthId, user_id: id('Sam'), income: 2250 },
    ],
  });
  return { lineId: line.id };
}

test('each share is marked paid, by its member or the other one', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  const sam = await joinAs(page, browser, 'Sam');
  const key = monthKeyFromNow();
  const { lineId } = await month(page, key);

  await page.goto(`/#/month/${key}/split`);
  const alex = card(page, 'Alex');
  await expect(alex.getByTestId('share')).toHaveText(/1\s188,00\s€/);
  await expect(alex.getByTestId('share-status')).toContainText('À verser');

  // Alex marks his own share paid.
  await alex.getByRole('button', { name: 'J’ai versé ma part' }).click();
  const sheet = page.getByRole('dialog', { name: 'Confirmer le versement' });
  await expect(sheet).toContainText('Marquer votre part comme versée ?');
  await expect(sheet.getByTestId('confirm-amount')).toHaveText(/1\s188,00\s€/);
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(alex.getByTestId('share-status')).toHaveAttribute('data-state', 'paid');
  await expect(alex.getByTestId('paid-on')).toHaveText(`Versée le ${shortDay()}`);

  // Sam forgot: Alex marks Sam's share, and Sam sees who did.
  const samCard = card(page, 'Sam');
  await samCard.getByRole('button', { name: 'Marquer sa part versée' }).click();
  await expect(sheet).toContainText('Marquer la part de Sam comme versée ?');
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await sam.goto(`/#/month/${key}/split`);
  await expect(card(sam, 'Sam').getByTestId('paid-on')).toHaveText(
    `Versée le ${shortDay()} · marquée par Alex`,
  );

  // The budget rises: Sam has the rest to pay.
  await api(page, `lines?id=eq.${lineId}`, { method: 'PATCH', body: { budget: 2210 } });
  const samOwn = card(sam, 'Sam');
  await sam.reload();
  await expect(samOwn.getByTestId('share-rest')).toContainText(/22,50\s€/);
  await samOwn.getByRole('button', { name: 'J’ai versé le reste' }).click();
  const samSheet = sam.getByRole('dialog', { name: 'Confirmer le versement' });
  await expect(samSheet.getByTestId('confirm-amount')).toHaveText(/22,50\s€/);
  await samSheet.getByRole('button', { name: 'Confirmer' }).click();
  await expect(samOwn.getByTestId('share-status')).toHaveAttribute('data-state', 'paid');

  // The budget falls: Sam paid too much, and leaves it in the treasury.
  await api(page, `lines?id=eq.${lineId}`, { method: 'PATCH', body: { budget: 2130 } });
  await sam.reload();
  await expect(samOwn.getByTestId('share-over')).toContainText(/36,00\s€/);
  await samOwn.getByRole('button', { name: 'Les laisser en trésorerie' }).click();
  await expect(samOwn.getByTestId('share-status')).toHaveAttribute('data-state', 'paid');
  await sam.goto('/#/treasury');
  await expect(sam.getByTestId('treasury-history')).toContainText(/Trop versé de Sam.*\+36,00/);

  // Alex cancels his own: his share is to pay again.
  await page.reload();
  await alex.getByRole('button', { name: 'Annuler' }).click();
  await expect(alex.getByTestId('share-status')).toHaveAttribute('data-state', 'due');
});

test('a share is still marked paid once its month is locked', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  const key = closedMonth();
  await month(page, key, true);

  await page.goto(`/#/month/${key}/split`);
  await expect(page.getByLabel('Revenu de Alex')).toBeDisabled();
  await card(page, 'Sam').getByRole('button', { name: 'Marquer sa part versée' }).click();
  const sheet = page.getByRole('dialog', { name: 'Confirmer le versement' });
  await sheet.getByLabel('Versée le').fill(`${key}-28`);
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await expect(card(page, 'Sam').getByTestId('paid-on')).toContainText('Versée le 28');
});

test('changing the split shows what it does to a paid share first', async ({ page, browser }) => {
  await newHousehold(page, 'Alex');
  await joinAs(page, browser, 'Sam');
  const key = monthKeyFromNow();
  await month(page, key);
  await page.goto(`/#/month/${key}/split`);
  const samCard = card(page, 'Sam');
  await samCard.getByRole('button', { name: 'Marquer sa part versée' }).click();
  const paying = page.getByRole('dialog', { name: 'Confirmer le versement' });
  await paying.getByRole('button', { name: 'Confirmer' }).click();
  await expect(samCard.getByTestId('share-status')).toHaveAttribute('data-state', 'paid');

  // Another mode: cancelled, nothing changes.
  const equal = page.getByRole('dialog', { name: 'Passer en 50/50 ?' });
  await page.getByRole('button', { name: '50/50' }).click();
  await expect(equal.locator('[data-change="Sam"]')).toContainText(
    /1\s080,00\s€.*au lieu de 972,00\s€.*Déjà versé : 972,00\s€\. Il restera 108,00\s€ à verser\./,
  );
  await equal.getByRole('button', { name: 'Annuler' }).click();
  await expect(equal).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Prorata' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(samCard.getByTestId('share')).toHaveText(/972,00\s€/);

  // An income: cancelled, its field shows the saved one again.
  const income = page.getByRole('textbox', { name: 'Revenu de Sam' });
  await income.fill('1000');
  await income.press('Tab');
  const change = page.getByRole('dialog', { name: 'Modifier le revenu de Sam ?' });
  await expect(change).toContainText(/Trop versé : 396,00\s€\./);
  await change.getByRole('button', { name: 'Annuler' }).click();
  await expect(income).toHaveValue('2250,00');

  // By hand: the percentage is chosen with its effect in sight, then confirmed.
  await page.getByRole('button', { name: 'Manuel' }).click();
  const manual = page.getByRole('dialog', { name: 'Passer en manuel ?' });
  const percent = manual.getByLabel('Part de Alex en %');
  await expect(percent).toHaveValue('55,00');
  await percent.fill('120');
  await manual.getByRole('button', { name: 'Confirmer' }).click();
  await expect(manual.getByRole('alert')).toBeVisible();
  await percent.fill('50');
  await expect(manual).toContainText(/Il restera 108,00\s€ à verser\./);
  await manual.getByRole('button', { name: 'Confirmer' }).click();
  await expect(manual).toHaveCount(0);
  await expect(samCard.getByTestId('share-rest')).toContainText(/108,00\s€/);
  await expect(page.getByLabel('Part de Alex en %')).toHaveValue('50,00');
});
