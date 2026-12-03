import { expect, test } from '@playwright/test';

test.describe('in French', () => {
  test.use({ locale: 'fr-FR' });

  test('shows the brand and asks visitors to sign in', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.wordmark')).toHaveText('Squirl');
    await expect(page).toHaveURL(/#\/signin$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });

  test('sends unknown routes to the sign-in page', async ({ page }) => {
    await page.goto('/#/nowhere');
    await expect(page).toHaveURL(/#\/signin$/);
  });
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('follows the browser language', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
