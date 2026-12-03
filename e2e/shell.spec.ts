import { expect, test } from '@playwright/test';

test.describe('in French', () => {
  test.use({ locale: 'fr-FR' });

  test('shows the brand and the home page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.wordmark')).toHaveText('Squirl');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue sur Squirl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  });

  test('uses hash routing and sends unknown routes home', async ({ page }) => {
    await page.goto('/#/nowhere');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenue sur Squirl');
  });
});

test.describe('in English', () => {
  test.use({ locale: 'en-US' });

  test('follows the browser language', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to Squirl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  });
});
