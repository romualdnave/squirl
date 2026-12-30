import { expect, test } from '@playwright/test';
import {
  backHome,
  currentMonthFr,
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
  await expect(page.getByTestId('household-reminder')).toContainText(
    'Vous tenez ce budget à deux ?',
  );
  await openSettings(page);
  await expect(page.getByTestId('members')).toContainText('Alex');

  // Alex invites Sam right away, without planning their place.
  await expect(page.getByTestId('duo-card')).toContainText('Vous tenez ce budget à deux ?');
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  await expect(page.getByTestId('invite-card')).toContainText('Inviter votre conjoint');
  await expect(page.getByTestId('invite-expiry')).toContainText('Valable jusqu’au');
  const link = (await page.getByTestId('invite-link').textContent())!.trim();
  expect(link).toMatch(/#\/join\/[a-z]+(-[a-z]+){4}-\d{4}$/);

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

  // Once the account is confirmed, Sam confirms joining.
  await expect(sam.getByTestId('invite-banner')).toHaveText(
    'Alex vous invite à rejoindre le foyer Alex & Sam.',
  );
  await expect(sam.getByLabel('Votre prénom')).toHaveValue('Sam');
  await sam.getByRole('button', { name: 'Rejoindre le foyer' }).click();
  await expect(sam.getByTestId('household-name')).toHaveText('Alex & Sam');
  await expect(sam.getByTestId('household-reminder')).toHaveCount(0);
  await openSettings(sam);
  await expect(sam.getByTestId('members')).toContainText('Alex');
  await expect(sam.getByTestId('members')).toContainText('Sam');

  // The invitation is used up.
  await sam.goto(link);
  await expect(sam.getByRole('alert')).toContainText("Cette invitation n'est plus valable");
  await samContext.close();

  // Alex sees Sam, and no longer needs to invite anyone.
  await page.reload();
  await expect(page.getByTestId('members')).toContainText('Sam');
  await expect(page.getByTestId('invite-card')).toHaveCount(0);
  await expect(page.getByTestId('duo-card')).toHaveCount(0);
  await backHome(page);
  await expect(page.getByTestId('household-reminder')).toHaveCount(0);

  // Signing out (from the profile) and in again leads back home.
  await page.getByRole('link', { name: 'Profil' }).click();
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
  await openSettings(page);
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  const code = (await page.getByTestId('invite-code').textContent())!.replace('Code :', '').trim();

  const samContext = await browser.newContext({ locale: 'fr-FR' });
  const sam = await samContext.newPage();
  await sam.goto(page.url().replace(/#.*$/, '#/signup'));
  await signUp(sam, 'Sam', samEmail);
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  // A mistyped code is not "no longer valid": it is not checked at all.
  await sam.getByLabel("Code d'invitation").fill('acorn-maple');
  await sam.getByRole('button', { name: 'Continuer' }).click();
  await expect(sam.getByRole('alert')).toHaveText(
    'Code incomplet ou mal saisi. Vérifiez-le, ou collez le lien reçu.',
  );
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await sam.getByLabel("Code d'invitation").fill(`  ${code.toUpperCase()} `);
  await sam.getByRole('button', { name: 'Continuer' }).click();
  await expect(sam.getByTestId('invite-banner')).toHaveText(
    'Alex vous invite à rejoindre le foyer Foyer Alex.',
  );
  // Signed in, the screen offers the profile and a way back.
  await expect(sam.getByTestId('profile-link')).toBeVisible();
  await sam.getByRole('link', { name: 'Annuler' }).click();
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await sam.getByLabel("Code d'invitation").fill(code);
  await sam.getByRole('button', { name: 'Continuer' }).click();
  await sam.getByRole('button', { name: 'Rejoindre le foyer' }).click();
  await expect(sam.getByTestId('household-name')).toHaveText('Foyer Alex');
  await samContext.close();
});

test('a forgotten password is replaced with an emailed code', async ({ page }) => {
  const email = uniqueEmail('kim');
  await page.goto('/#/signup');
  await signUp(page, 'Kim', email);
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();
  await page.getByRole('link', { name: 'Profil' }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();

  await page.getByRole('link', { name: 'Mot de passe oublié ?' }).click();
  await page.getByLabel('Adresse e-mail').fill(email);
  const mail = await inbox(page.request, email);
  await page.getByRole('button', { name: 'Recevoir un code' }).click();
  await page.getByLabel('Code reçu par e-mail').fill(await mail.code());
  await page.getByLabel('Nouveau mot de passe').fill('another long password');
  await page.getByRole('button', { name: 'Changer le mot de passe' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();

  await page.getByRole('link', { name: 'Profil' }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill('another long password');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();
});

test('an account without a household reaches its profile from the header', async ({ page }) => {
  const email = uniqueEmail('kim');
  await page.goto('/#/signup');
  await signUp(page, 'Kim', email);
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();
  // The start screen no longer signs out: the profile does.
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toHaveCount(0);

  // Creating a household can be cancelled.
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByRole('link', { name: 'Annuler' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kim' })).toBeVisible();

  // The avatar sits in the header, on the logo's line.
  const avatar = page.getByRole('link', { name: 'Profil' });
  const [logo, link] = await Promise.all([
    page.locator('.wordmark').boundingBox(),
    avatar.boundingBox(),
  ]);
  expect(Math.abs(logo!.y + logo!.height / 2 - (link!.y + link!.height / 2))).toBeLessThan(2);
  await avatar.click();

  // Only what belongs to the account.
  await expect(page.getByTestId('profile-name')).toHaveText('Kim');
  await expect(page.getByTestId('profile-email')).toHaveText(email);
  await expect(page.getByTestId('profile-household')).toHaveCount(0);
  await expect(page.getByTestId('categories-link')).toHaveCount(0);
  await expect(page.getByTestId('notifications-link')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Quitter le foyer' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Nouveautés' })).toBeVisible();

  // The first name changes on the account alone.
  await page.getByRole('button', { name: 'Modifier : Prénom' }).click();
  const sheet = page.getByRole('dialog', { name: 'Changer de prénom' });
  await sheet.getByLabel('Prénom').fill('Kimberley');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('profile-name')).toHaveText('Kimberley');

  // The language too.
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Kimberley' })).toBeVisible();
  await page.getByRole('link', { name: 'Profile' }).click();
  await page.getByRole('button', { name: 'Français' }).click();
  await page.getByRole('link', { name: 'Accueil' }).click();
  await expect(page.getByRole('heading', { name: 'Bienvenue, Kimberley' })).toBeVisible();
});

test('the profile leads back to the screen it was opened from', async ({ page }) => {
  await page.goto('/#/signup');
  await signUp(page, 'Kim', uniqueEmail('kim'));
  const avatar = page.getByTestId('profile-link');
  const back = page.getByTestId('back');

  // From "Créer un foyer", even after a detour through a screen the profile opens.
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await avatar.click();
  await page.getByRole('link', { name: /Nouveautés/ }).click();
  await page.getByRole('link', { name: 'Profil' }).click();
  await expect(back).toHaveAccessibleName('Retour : Créer un foyer');
  await back.click();
  await expect(page.getByRole('heading', { name: 'Créer un foyer' })).toBeVisible();

  // From a month, named after it.
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Kim');
  await page.goto(page.url().replace(/#.*$/, `#/month/${monthKeyFromNow()}`));
  await avatar.click();
  await expect(back).toHaveAccessibleName(`Retour : ${currentMonthFr(true)}`);
  await back.click();
  await expect(page).toHaveURL(new RegExp(`#/month/${monthKeyFromNow()}$`));

  // From the household settings, which have the avatar.
  await page.goto(page.url().replace(/#.*$/, '#/household'));
  await avatar.click();
  await expect(back).toHaveAccessibleName('Retour : Réglages du foyer');
  await back.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages du foyer');

  // Opened first, it leads to the household.
  await avatar.click();
  await page.reload();
  await expect(back).toHaveAccessibleName('Retour : Foyer');
  await back.click();
  await expect(page.getByTestId('household-name')).toHaveText('Foyer Kim');
});

test('the household settings rename the household and lead to the categories', async ({
  page,
  browser,
}) => {
  await newHousehold(page, 'Alex');
  const settings = page.getByTestId('settings-link');
  await expect(settings).toHaveAccessibleName('Réglages du foyer');
  // The cog sits on the household name's line.
  const [title, cog] = await Promise.all([
    page.getByTestId('household-name').boundingBox(),
    settings.boundingBox(),
  ]);
  expect(Math.abs(title!.y + title!.height / 2 - (cog!.y + cog!.height / 2))).toBeLessThan(2);
  await openSettings(page);

  // The way back, the title and the avatar share one line, without the logo.
  await expect(page.locator('.wordmark')).toHaveCount(0);
  const middles = await Promise.all(
    [
      page.getByTestId('back'),
      page.getByRole('heading', { level: 1 }),
      page.getByTestId('profile-link'),
    ].map(async (item) => {
      const box = (await item.boundingBox())!;
      return box.y + box.height / 2;
    }),
  );
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);

  // Renamed from the settings: shown there and on the home.
  await page.getByRole('button', { name: 'Modifier : Nom du foyer' }).click();
  const sheet = page.getByRole('dialog', { name: 'Nom du foyer' });
  await expect(sheet.getByLabel('Nom du foyer')).toHaveValue('Foyer Alex');
  await sheet.getByLabel('Nom du foyer').fill('');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Champ obligatoire.');
  await sheet.getByLabel('Nom du foyer').fill('Chez nous');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('settings-name')).toHaveText('Chez nous');

  // The categories lead back to the settings.
  await page.getByTestId('categories-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Catégories');
  await page.getByRole('link', { name: 'Réglages du foyer' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages du foyer');
  await backHome(page);
  await expect(page.getByTestId('household-name')).toHaveText('Chez nous');

  // The other member may rename it too: the new name shows at once on Alex's
  // home, without reloading.
  const sam = await joinAs(page, browser, 'Sam');
  await openSettings(sam);
  await sam.getByRole('button', { name: 'Modifier : Nom du foyer' }).click();
  const samSheet = sam.getByRole('dialog', { name: 'Nom du foyer' });
  await samSheet.getByLabel('Nom du foyer').fill('Alex & Sam');
  await samSheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sam.getByTestId('settings-name')).toHaveText('Alex & Sam');
  await expect(page.getByTestId('household-name')).toHaveText('Alex & Sam');
  await openSettings(page);
  await expect(page.getByTestId('settings-name')).toHaveText('Alex & Sam');
});
