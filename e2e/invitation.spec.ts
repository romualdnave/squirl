import { Browser, expect, Page, test } from '@playwright/test';
import { newHousehold, openSettings, signUp, uniqueEmail } from './support';

test.use({ locale: 'fr-FR' });

/** Alex's household and an invitation link, created from the settings. */
async function invitation(page: Page): Promise<string> {
  await newHousehold(page, 'Alex');
  await openSettings(page);
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  return (await page.getByTestId('invite-link').textContent())!.trim();
}

async function otherDevice(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'fr-FR' });
  return context.newPage();
}

test('the invited person declines without an account', async ({ page, browser }) => {
  const link = await invitation(page);

  const sam = await otherDevice(browser);
  await sam.goto(link);
  await sam.getByRole('button', { name: "Ce n'est pas pour moi" }).click();
  await expect(sam.getByRole('dialog')).toContainText('Alex pourra en créer un nouveau');
  await sam.getByRole('button', { name: 'Refuser l’invitation' }).click();
  await expect(sam.getByRole('heading', { name: 'Connexion' })).toBeVisible();
  await expect(sam.getByTestId('signin-notice')).toHaveText(
    'Invitation refusée : le lien ne fonctionne plus.',
  );

  // The link no longer works, and creating an account no longer joins anything.
  await sam.goto(link);
  await expect(sam.getByRole('alert')).toContainText("Cette invitation n'est plus valable");
  await sam.close();

  // Alex's settings tell when it was declined, until a new code is created.
  await page.reload();
  await expect(page.getByTestId('invite-notice')).toContainText('L’invitation a été refusée le');
  await expect(page.getByTestId('duo-card')).toBeVisible();
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  await expect(page.getByTestId('invite-link')).not.toHaveText(link);
  await expect(page.getByTestId('invite-notice')).toHaveCount(0);
});

test('the invited person confirms or declines once signed up', async ({ page, browser }) => {
  const link = await invitation(page);

  const sam = await otherDevice(browser);
  await sam.goto(link);
  await sam.getByRole('link', { name: 'Créer mon compte' }).click();
  await signUp(sam, 'Sam', uniqueEmail('sam'));

  // Nothing is joined yet: the invitation asks first.
  await expect(sam.getByRole('button', { name: 'Rejoindre le foyer' })).toBeVisible();
  await sam.getByRole('button', { name: "Ce n'est pas pour moi" }).click();
  await expect(sam.getByRole('dialog')).toContainText('Foyer Alex');
  await sam.getByRole('button', { name: 'Refuser l’invitation' }).click();
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await expect(sam.getByTestId('start-notice')).toHaveText('Vous avez refusé l’invitation d’Alex.');

  // Signing in again leads to the start screen, not back to the invitation.
  await sam.reload();
  await expect(sam.getByRole('heading', { name: 'Bienvenue, Sam' })).toBeVisible();
  await expect(sam.getByTestId('start-notice')).toHaveCount(0);
  await sam.close();
});

test('the household cancels an invitation sent by mistake', async ({ page, browser }) => {
  const link = await invitation(page);

  await page
    .getByTestId('invite-card')
    .getByRole('button', { name: 'Annuler l’invitation' })
    .click();
  await expect(page.getByRole('dialog')).toContainText('Annuler l’invitation');
  await page.getByRole('button', { name: 'Garder l’invitation' }).click();
  await expect(page.getByTestId('invite-link')).toHaveText(link);

  await page
    .getByTestId('invite-card')
    .getByRole('button', { name: 'Annuler l’invitation' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Annuler l’invitation' }).click();
  await expect(page.getByTestId('invite-notice')).toHaveText(
    'Invitation annulée : le lien ne fonctionne plus.',
  );
  await expect(page.getByTestId('duo-card')).toBeVisible();
  await expect(page.getByTestId('invite-link')).toHaveCount(0);

  const sam = await otherDevice(browser);
  await sam.goto(link);
  await expect(sam.getByRole('alert')).toContainText("Cette invitation n'est plus valable");
  await sam.close();

  // After a reload, nothing is left to say.
  await page.reload();
  await expect(page.getByTestId('duo-card')).toBeVisible();
  await expect(page.getByTestId('invite-notice')).toHaveCount(0);
});
