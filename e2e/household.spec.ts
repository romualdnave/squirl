import { Page, expect, test } from '@playwright/test';
import { inbox, uniqueEmail } from './support';

test.use({ locale: 'fr-FR' });

const password = 'correct horse battery';

async function signUp(page: Page, name: string, email: string) {
  await page.getByLabel('Prénom').fill(name);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  const mail = await inbox(page.request, email);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifiez votre e-mail' })).toBeVisible();
  await page.getByLabel('Code reçu par e-mail').fill(await mail.code());
  await page.getByRole('button', { name: 'Valider' }).click();
}

test('a couple sets up their household through an invitation', async ({ page, browser }) => {
  const alexEmail = uniqueEmail('alex');
  const samEmail = uniqueEmail('sam');

  // Alex creates an account and the household.
  await page.goto('/');
  await page.getByRole('link', { name: 'Créer un compte' }).click();
  await signUp(page, 'Alex', alexEmail);
  await expect(page.getByRole('heading', { name: 'Bienvenue, Alex' })).toBeVisible();
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await expect(page.getByLabel('Nom du foyer')).toHaveValue('Foyer Alex');
  await page.getByLabel('Nom du foyer').fill('Alex & Sam');
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Alex & Sam');
  await expect(page.getByTestId('members')).toContainText('Alex');

  // Alex invites Sam.
  await page.getByRole('button', { name: 'Créer une invitation' }).click();
  const link = (await page.getByTestId('invite-link').textContent())!.trim();
  expect(link).toMatch(/#\/join\/[a-z]+-[a-z]+-\d{3}$/);

  // Sam opens the link on another device, without an account.
  const samContext = await browser.newContext({ locale: 'fr-FR' });
  const sam = await samContext.newPage();
  await sam.goto(link);
  await expect(sam.getByTestId('invite-banner')).toHaveText(
    'Alex vous invite à rejoindre le foyer Alex & Sam.',
  );
  await sam.getByRole('link', { name: 'Créer mon compte' }).click();
  await expect(sam.getByTestId('invite-banner')).toBeVisible();
  await signUp(sam, 'Sam', samEmail);

  // Confirming the account was enough to join the household.
  await expect(sam.getByTestId('household-name')).toHaveText('Alex & Sam');
  await expect(sam.getByTestId('members')).toContainText('Alex');
  await expect(sam.getByTestId('members')).toContainText('Sam');

  // The invitation is used up.
  await sam.goto(link);
  await expect(sam.getByRole('alert')).toContainText("Cette invitation n'est plus valable");
  await samContext.close();

  // Alex sees Sam, and no longer needs to invite anyone.
  await page.reload();
  await expect(page.getByTestId('members')).toContainText('Sam');
  await expect(page.getByRole('button', { name: 'Créer une invitation' })).toHaveCount(0);

  // Signing out and in again leads back home.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill(alexEmail);
  await page.getByLabel('Mot de passe').fill('wrong password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toHaveText('Adresse e-mail ou mot de passe incorrect.');
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Alex & Sam');
});

test('an existing account joins by typing the code', async ({ page, browser }) => {
  const alexEmail = uniqueEmail('alex');
  const samEmail = uniqueEmail('sam');

  await page.goto('/#/signup');
  await signUp(page, 'Alex', alexEmail);
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await page.getByRole('button', { name: 'Créer une invitation' }).click();
  const code = (await page.getByTestId('invite-code').textContent())!.replace('Code :', '').trim();

  const samContext = await browser.newContext({ locale: 'fr-FR' });
  const sam = await samContext.newPage();
  await sam.goto(page.url().replace(/#.*$/, '#/signup'));
  await signUp(sam, 'Sam', samEmail);
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await sam.getByLabel("Code d'invitation").fill(`  ${code.toUpperCase()} `);
  await sam.getByRole('button', { name: 'Continuer' }).click();
  await expect(sam.getByTestId('invite-banner')).toHaveText(
    'Alex vous invite à rejoindre le foyer Foyer Alex.',
  );
  await sam.getByRole('button', { name: 'Rejoindre le foyer' }).click();
  await expect(sam.getByTestId('household-name')).toHaveText('Foyer Alex');
  await samContext.close();
});

test('a forgotten password is replaced with an emailed code', async ({ page }) => {
  const email = uniqueEmail('kim');
  await page.goto('/#/signup');
  await signUp(page, 'Kim', email);
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();

  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await page.getByLabel('Adresse e-mail').fill(email);
  const mail = await inbox(page.request, email);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await page.getByLabel('Code reçu par e-mail').fill(await mail.code());
  await page.getByLabel('Nouveau mot de passe').fill('another long password');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill('another long password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();
});

test('a wrong code is refused', async ({ page }) => {
  await page.goto('/#/signup');
  await page.getByLabel('Prénom').fill('Lou');
  await page.getByLabel('Adresse e-mail').fill(uniqueEmail('lou'));
  await page.getByLabel('Mot de passe').fill(password);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await page.getByLabel('Code reçu par e-mail').fill('000000');
  await page.getByRole('button', { name: 'Valider' }).click();
  await expect(page.getByRole('alert')).toHaveText('Code incorrect ou expiré.');
});
