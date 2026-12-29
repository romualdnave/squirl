import { expect, test } from '@playwright/test';
import {
  inbox,
  joinAs,
  monthKeyFromNow,
  newHousehold,
  openSettings,
  password,
  signUp,
  uniqueEmail,
} from './support';

test.use({ locale: 'fr-FR' });

test('the profile changes the name, password and address; the settings leave the household', async ({
  page,
  browser,
}) => {
  const email = uniqueEmail('alex');
  await page.goto('/#/signup');
  await signUp(page, 'Alex', email);
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');
  // Signed in: no tagline and no language button; the language is in Profile.
  await expect(page.locator('.tagline')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Langue :/ })).toHaveCount(0);
  const sam = await joinAs(page, browser, 'Sam');

  await openSettings(sam);
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(page.getByTestId('profile-name')).toHaveText('Alex');
  await expect(page.getByTestId('profile-email')).toHaveText(email);
  // The household's own settings are no longer in the profile.
  await expect(page.getByTestId('categories-link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitter le foyer' })).toHaveCount(0);

  // First name: shown to the other member at once.
  await page.getByRole('button', { name: 'Modifier : Prénom' }).click();
  let sheet = page.getByRole('dialog', { name: 'Changer de prénom' });
  await sheet.getByLabel('Prénom').fill('Alexandre');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('profile-name')).toHaveText('Alexandre');
  await expect(sam.getByTestId('members')).toContainText('Alexandre');

  // Password: the current one is checked first.
  await page.getByRole('button', { name: 'Modifier : Mot de passe' }).click();
  sheet = page.getByRole('dialog', { name: 'Changer de mot de passe' });
  await sheet.getByLabel('Mot de passe actuel').fill('not my password');
  await sheet.getByLabel('Nouveau mot de passe').fill('a brand new password');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Mot de passe actuel incorrect.');
  await sheet.getByLabel('Mot de passe actuel').fill(password);
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('status')).toHaveText('Mot de passe changé.');

  // Address: a code to each address confirms the change.
  const newEmail = uniqueEmail('alexandre');
  await page.getByRole('button', { name: 'Modifier : Adresse e-mail' }).click();
  sheet = page.getByRole('dialog', { name: 'Changer d’adresse e-mail' });
  await sheet.getByLabel('Nouvelle adresse e-mail').fill(newEmail);
  await sheet.getByLabel('Mot de passe actuel').fill('a brand new password');
  const oldBox = await inbox(page.request, email);
  const newBox = await inbox(page.request, newEmail);
  await sheet.getByRole('button', { name: 'Recevoir les codes' }).click();
  await sheet.getByLabel(`Code reçu à ${email}`).fill(await oldBox.code());
  await sheet.getByLabel(`Code reçu à ${newEmail}`).fill(await newBox.code());
  await sheet.getByRole('button', { name: 'Confirmer' }).click();
  await expect(page.getByRole('status')).toHaveText('Adresse e-mail changée.');
  await expect(page.getByTestId('profile-email')).toHaveText(newEmail);

  // Both changes hold at the next sign-in.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill(newEmail);
  await page.getByLabel('Mot de passe').fill('a brand new password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Alex');

  // Sam leaves from the settings: Alex keeps the household and can invite again.
  await openSettings(page);
  await sam.getByRole('button', { name: 'Quitter le foyer' }).click();
  sheet = sam.getByRole('dialog', { name: 'Quitter « Foyer Alex » ?' });
  await expect(sheet).toContainText('Alexandre garde le foyer et toutes ses données.');
  await sheet.getByRole('button', { name: 'Quitter le foyer' }).click();
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await expect(page.getByTestId('members')).not.toContainText('Sam');
  await expect(page.getByRole('button', { name: 'L’inviter maintenant' })).toBeVisible();

  // The last member deletes the household when leaving.
  await page.getByRole('button', { name: 'Quitter le foyer' }).click();
  sheet = page.getByRole('dialog', { name: 'Quitter « Foyer Alex » ?' });
  await expect(sheet).toContainText('Vous êtes le seul membre');
  await sheet.getByRole('button', { name: 'Supprimer le foyer' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Alexandre' })).toBeVisible();
});

test('the profile is one tap away from every screen but itself and those it opens', async ({
  page,
}) => {
  await newHousehold(page, 'Alex');
  const avatar = page.getByTestId('profile-link');
  const base = page.url().replace(/#.*$/, '#');
  for (const path of [
    '/home',
    '/household',
    '/treasury',
    '/categories',
    `/month/${monthKeyFromNow()}`,
  ]) {
    await page.goto(`${base}${path}`);
    await expect(avatar).toBeVisible();
    await expect(avatar).toHaveText('A');
  }

  await avatar.click();
  await expect(page.getByTestId('profile-name')).toHaveText('Alex');
  // No avatar on the profile itself, nor on the screens it opens, which lead back to it.
  await expect(avatar).toHaveCount(0);
  for (const link of [
    page.getByTestId('notifications-link'),
    page.getByRole('link', { name: /Nouveautés/ }),
  ]) {
    await link.click();
    await expect(avatar).toHaveCount(0);
    await page.getByRole('link', { name: 'Profil' }).click();
    await expect(page.getByTestId('profile-name')).toHaveText('Alex');
  }
});

test('signing out offline still signs this device out', async ({ page }) => {
  await newHousehold(page, 'Alex');
  await page.getByTestId('profile-link').click();
  await page.route('**/auth/v1/logout**', (route) => route.abort('internetdisconnected'));
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/signin/);

  await page.reload();
  await expect(page).toHaveURL(/signin/);
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith('-auth-token'))),
  ).toEqual([]);
});
