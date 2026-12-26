import { expect, test } from '@playwright/test';
import { newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('what’s new shows the releases and remembers they were read', async ({ page }) => {
  await newHousehold(page, 'Alex');
  // A new account has nothing to read.
  await expect(page.getByTestId('profile-link')).toBeVisible();
  await expect(page.getByLabel('non lu')).toHaveCount(0);

  // An account from before the notes existed has everything to read.
  const status = await page.evaluate(
    async ({ url, key }) => {
      const stored = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k))!;
      const { access_token } = JSON.parse(localStorage.getItem(stored)!) as {
        access_token: string;
      };
      const response = await fetch(`${url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: key,
          Authorization: `Bearer ${access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ data: { lastSeenRelease: null } }),
      });
      // The device keeps the user it signed in with: forget the release there too.
      const session = JSON.parse(localStorage.getItem(stored)!) as {
        user: { user_metadata: Record<string, unknown> };
      };
      delete session.user.user_metadata['lastSeenRelease'];
      localStorage.setItem(stored, JSON.stringify(session));
      return response.status;
    },
    {
      url: process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321',
      key: process.env['SUPABASE_ANON_KEY'] ?? '',
    },
  );
  expect(status).toBe(200);
  await page.reload();
  await expect(page.getByTestId('profile-link').getByLabel('non lu')).toBeVisible();

  await page.getByRole('link', { name: 'Profil' }).click();
  const row = page.getByRole('link', { name: /Nouveautés/ });
  await expect(row).toContainText('1.2.2');
  await expect(row.getByLabel('non lu')).toBeVisible();
  await row.click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nouveautés');
  // Every release, the latest first, each unread.
  const latest = page.locator('[data-version="1.2.2"]');
  await expect(latest.getByRole('heading')).toHaveText(
    'Des écrans plus rapides, des panneaux qui ne font plus bouger la page',
  );
  await expect(latest).toContainText('Nouveau');
  const release = page.locator('[data-version="1.0.0"]');
  await expect(release.getByRole('heading')).toHaveText('Première version');
  await expect(release).toContainText('Nouveau');

  // Read: the marks are gone, and stay gone.
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByRole('link', { name: /Nouveautés/ }).getByLabel('non lu')).toHaveCount(0);
  await page.reload();
  await page.getByRole('link', { name: 'Foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
  await expect(page.getByLabel('non lu')).toHaveCount(0);
});
