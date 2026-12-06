import { expect, test } from '@playwright/test';
import { api, monthKeyFromNow, newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('a notification’s link opens its screen on what it is about, highlighted', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');
  const key = monthKeyFromNow();
  const monthId = await api<string>(page, 'rpc/prepare_month', {
    method: 'POST',
    body: { p_month: `${key}-01` },
  });
  // Enough lines for the target to be off the screen at first.
  const lines = await api<{ id: string; label: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: Array.from({ length: 14 }, (_, i) => ({
      month_id: monthId,
      label: `Ligne ${i + 1}`,
      kind: 'envelope',
      budget: 50,
      position: i,
    })),
  });
  const parent = lines.at(-1)!;
  const [child] = await api<{ id: string }[]>(page, 'lines', {
    method: 'POST',
    admin: true,
    body: {
      month_id: monthId,
      parent_id: parent.id,
      label: 'Sous-ligne',
      kind: 'envelope',
      budget: 20,
      position: 0,
    },
  });
  const [receipt] = await api<{ id: string }[]>(page, 'receipts', {
    method: 'POST',
    admin: true,
    body: { month_id: monthId, label: 'Mutuelle', amount: 30, received_on: `${key}-03` },
  });

  // N3 on an expense: the month, its line shown (its parent opened) and highlighted.
  await page.goto(`#/month/${key}?line=${child.id}`);
  const line = page.locator(`[data-line-id="${child.id}"]`);
  await expect(line).toHaveClass(/spotlight/);
  await expect(line).toBeInViewport();
  // For a moment only.
  await expect(line).not.toHaveClass(/spotlight/, { timeout: 4000 });

  // N3 on an income: its entry.
  await page.goto(`#/month/${key}?receipt=${receipt.id}`);
  const entry = page.locator(`[data-receipt-id="${receipt.id}"]`);
  await expect(entry).toHaveClass(/spotlight/);
  await expect(entry).toBeInViewport();

  // A share or an income asked: the split screen, on the member's own card.
  await page.goto(`#/month/${key}/split?member=me`);
  const card = page.locator('section.member[data-member="Alex"]');
  await expect(card).toHaveClass(/spotlight/);
  await expect(card).toBeInViewport();

  // Without a target, nothing is highlighted.
  await page.goto(`#/month/${key}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.spotlight')).toHaveCount(0);
});
