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

test.describe('outside a session', () => {
  test.use({ locale: 'fr-FR' });

  test('every screen carries the tagline under the logo, and no footer', async ({ page }) => {
    const tagline = page.locator('.tagline');
    for (const [route, title] of [
      ['/#/signin', 'Connexion'],
      ['/#/signup', 'Créer un compte'],
      ['/#/forgot', 'Mot de passe oublié'],
    ]) {
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(tagline).toHaveText('Le budget mensuel du foyer, à deux.');
      await expect(page.locator('footer')).toHaveCount(0);
    }
    // Forgot password: the way back to sign-in is centred.
    await expect(page.getByRole('link', { name: 'Se connecter' }).locator('..')).toHaveCSS(
      'text-align',
      'center',
    );
  });

  test('the language opens upward from the bottom right, applies at once and is remembered', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
    const toggle = page.getByRole('button', { name: 'Langue : Français' });
    const box = (await toggle.boundingBox())!;
    const viewport = page.viewportSize()!;
    expect(viewport.width - (box.x + box.width)).toBeLessThanOrEqual(21);
    expect(viewport.height - (box.y + box.height)).toBeLessThanOrEqual(21);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    const languages = page.getByRole('group', { name: 'Langue' });
    await expect(languages.getByRole('button', { name: 'Français' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const menu = (await languages.boundingBox())!;
    expect(menu.y + menu.height).toBeLessThanOrEqual(box.y);

    await languages.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.tagline')).toHaveText('The household monthly budget, for two.');
    await expect(languages).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await page.getByRole('button', { name: 'Language: English' }).click();
    await page
      .getByRole('group', { name: 'Language' })
      .getByRole('button', { name: 'Français' })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connexion');
  });
});
