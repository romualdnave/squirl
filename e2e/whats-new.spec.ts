import { expect, test } from '@playwright/test';
import { newHousehold } from './support';

test.use({ locale: 'fr-FR' });

test('what’s new shows the releases and remembers they were read', async ({ page }) => {
  await newHousehold(page, 'Alex');
  // A new account has nothing to read.
  const bell = page.getByTestId('bell');
  await expect(bell).toHaveAccessibleName('Notifications');
  await bell.click();
  await expect(page.getByRole('heading', { name: 'Rien pour le moment' })).toBeVisible();
  await page.getByRole('link', { name: 'Retour : Foyer' }).click();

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
        body: JSON.stringify({ data: { lastSeenRelease: null, joinedRelease: null } }),
      });
      // The device keeps the user it signed in with: forget the release there too.
      const session = JSON.parse(localStorage.getItem(stored)!) as {
        user: { user_metadata: Record<string, unknown> };
      };
      delete session.user.user_metadata['lastSeenRelease'];
      delete session.user.user_metadata['joinedRelease'];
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

  // The new version is announced among the notifications, and only there.
  await expect(bell).toHaveAccessibleName('Notifications, 1 non lue');
  await bell.click();
  const announced = page.getByRole('link', { name: /Nouveautés de Squirl 1\.6\.0/ });
  await expect(announced).toContainText('Payé, même moins cher que prévu');
  await expect(announced.getByLabel('Non lue')).toBeVisible();
  await announced.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nouveautés');
  // Every release, the latest first, each unread.
  const latest = page.locator('[data-version="1.6.0"]');
  await expect(latest.getByRole('heading')).toHaveText('Payé, même moins cher que prévu');
  await expect(latest).toContainText('Nouveau');
  const release = page.locator('[data-version="1.0.0"]');
  await expect(release.getByRole('heading')).toHaveText('Première version');
  await expect(release).toContainText('Nouveau');

  // It leads back to the notifications, and opened from there again, all is read.
  await page.getByRole('link', { name: 'Retour : Notifications' }).click();
  await announced.click();
  await expect(latest).toBeVisible();
  await expect(latest.getByText('Nouveau', { exact: true })).toHaveCount(0);
  await page.goto('/#/home');
  await page.reload();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
  await expect(bell).toHaveAccessibleName('Notifications');

  // The profile keeps its row, with the version, and leads back to itself.
  await page.getByTestId('profile-link').click();
  const row = page.getByRole('link', { name: /Nouveautés/ });
  await expect(row).toContainText('1.6.0');
  await row.click();
  await expect(page.getByRole('link', { name: 'Retour : Profil' })).toBeVisible();
});
