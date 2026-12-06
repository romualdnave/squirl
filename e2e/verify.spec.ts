import { expect, Page, test } from '@playwright/test';
import { inbox, password, uniqueEmail } from './support';

test.use({ locale: 'fr-FR' });

const codeField = (page: Page) => page.getByLabel('Code reçu par e-mail');
const refused = (page: Page) => page.getByText('Code incorrect ou expiré.');
const resent = (page: Page) => page.getByText('Un nouveau code vient de partir.');
const format = (page: Page) => page.getByText('6 chiffres.', { exact: true });

async function startSignUp(page: Page, name: string, email: string): Promise<void> {
  await page.goto('/#/signup');
  await page.getByLabel('Prénom').fill(name);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifiez votre e-mail' })).toBeVisible();
}

test('a mistyped address is corrected from the code screen', async ({ page }) => {
  const wrong = uniqueEmail('lou').replace('@', '@typo-');
  await startSignUp(page, 'Lou', wrong);
  await expect(page.getByTestId('verify-email')).toHaveText(wrong);
  await expect(
    page.getByText('Rien reçu ? Regardez dans les courriers indésirables.'),
  ).toBeVisible();

  // Back on the sign-up form, as it was.
  await page.getByRole('button', { name: 'Modifier l’adresse' }).click();
  await expect(page.getByRole('heading', { name: 'Créer un compte' })).toBeVisible();
  await expect(page.getByLabel('Prénom')).toHaveValue('Lou');
  await expect(page.getByLabel('Adresse e-mail')).toHaveValue(wrong);
  await expect(page.getByLabel('Mot de passe')).toHaveValue(password);

  // The right address gets the code, checked as soon as it has six digits.
  const right = uniqueEmail('lou');
  await page.getByLabel('Adresse e-mail').fill(right);
  const mail = await inbox(page.request, right);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByTestId('verify-email')).toHaveText(right);
  await codeField(page).fill(await mail.code());
  await expect(page.getByRole('heading', { name: 'Bienvenue, Lou' })).toBeVisible();
});

test('the code screen shows one message at a time', async ({ page }) => {
  await startSignUp(page, 'Noa', uniqueEmail('noa'));

  await codeField(page).fill('123');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(format(page)).toBeVisible();

  // Six digits are sent without pressing "Valider"; the refusal replaces the format message.
  await codeField(page).fill('000000');
  await expect(refused(page)).toBeVisible();
  await expect(format(page)).toHaveCount(0);
  await expect(codeField(page)).toHaveValue('000000');

  // Resending replaces the refusal (the local stack refuses a resend within a second of the first email).
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Renvoyer le code' }).click();
  await expect(resent(page)).toBeVisible();
  await expect(refused(page)).toHaveCount(0);

  // A new refusal replaces the resend message.
  await codeField(page).fill('000001');
  await expect(refused(page)).toBeVisible();
  await expect(resent(page)).toHaveCount(0);

  // A badly formed code replaces the refusal.
  await codeField(page).fill('12');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(format(page)).toBeVisible();
  await expect(refused(page)).toHaveCount(0);
});

test('an unverified account signing in can correct its address too', async ({ page }) => {
  const email = uniqueEmail('ilan');
  await startSignUp(page, 'Ilan', email);
  await page.goto('/#/signin');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('verify-email')).toHaveText(email);

  await page.getByRole('button', { name: 'Modifier l’adresse' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await expect(page.getByLabel('Adresse e-mail')).toHaveValue(email);
});
