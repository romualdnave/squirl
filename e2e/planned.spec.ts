import { Page, expect, test } from '@playwright/test';
import {
  api,
  currentMonthFr,
  monthKeyFromNow,
  newHousehold,
  ofMonth,
  openSettings,
  signUp,
  uniqueEmail,
} from './support';

test.use({ locale: 'fr-FR' });

function amount(text: string): RegExp {
  return new RegExp(`^${text.replace(/ /g, '\\s')}$`);
}

function card(page: Page, name: string) {
  return page.locator(`[data-member="${name}"]`);
}

test('a household is prepared for the planned member, who takes the place on joining', async ({
  page,
  browser,
}) => {
  // Alex creates the household, planning Sam's place from the start.
  await page.goto('/#/signup');
  await signUp(page, 'Alex', uniqueEmail('alex'));
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByLabel('Son prénom (facultatif)').fill('Sam');
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  // The home reminds Alex that Sam has not joined yet, and leads to the settings.
  const reminder = page.getByTestId('household-reminder');
  await expect(reminder).toContainText('Sam n’a pas encore rejoint le foyer');
  await expect(reminder).toContainText('Invitez Sam quand tout sera prêt');
  await reminder.click();
  await expect(page.getByTestId('planned-member')).toContainText('Sam');
  await expect(page.getByTestId('planned-member')).toContainText(
    'Place prévue · pas encore de compte',
  );
  await expect(page.getByTestId('duo-card')).toHaveCount(0);
  await expect(page.getByTestId('invite-card')).toContainText('Inviter Sam');

  // The first name is corrected.
  await page.getByRole('button', { name: 'Modifier la place de Sam' }).click();
  const sheet = page.getByRole('dialog', { name: 'Place prévue pour Sam' });
  await expect(sheet.getByLabel('Prénom')).toHaveValue('Sam');
  await sheet.getByLabel('Prénom').fill('Sami');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('planned-member')).toContainText('Sami');
  await expect(page.getByTestId('invite-card')).toContainText('Inviter Sami');

  // Alex enters both incomes for this month.
  await page.goto('/#/home');
  await page.getByRole('button', { name: `+ Commencer ${currentMonthFr()}` }).click();
  await page.getByRole('button', { name: 'Ajouter une ligne' }).click();
  const line = page.getByRole('dialog', { name: 'Nouvelle ligne' });
  await line.getByLabel('Libellé').fill('Loyer');
  await line.getByLabel('Budget').fill('2160');
  await line.getByRole('button', { name: /^Ajouter à / }).click();
  await expect(line).toHaveCount(0);
  await page.getByRole('link', { name: 'Répartition' }).click();
  await expect(page.getByTestId('alone-card')).toHaveCount(0);
  await expect(card(page, 'Sami').getByTestId('planned-note')).toHaveText(
    'Place prévue · vous saisissez son revenu',
  );
  await page.getByLabel('Revenu de Alex').fill('2750');
  await page.getByLabel('Revenu de Alex').press('Tab');
  await expect(page.getByLabel('Revenu de Alex')).toHaveValue('2750,00');
  await page.getByLabel('Revenu de Sami').fill('2250');
  await page.getByLabel('Revenu de Sami').press('Tab');
  await expect(card(page, 'Alex').getByTestId('coefficient')).toHaveText(amount('55,00 %'));
  await expect(card(page, 'Sami').getByTestId('share')).toHaveText(amount('972,00 €'));

  // The invitation: kept across a reload, and replaced on demand.
  await page.goto('/#/household');
  await page.getByRole('button', { name: 'Créer une invitation' }).click();
  await expect(page.getByTestId('invite-expiry')).toContainText('Valable jusqu’au');
  const first = (await page.getByTestId('invite-link').textContent())!.trim();
  await page.reload();
  await expect(page.getByTestId('invite-link')).toHaveText(first);
  await page.getByRole('button', { name: 'Nouveau code' }).click();
  await expect(page.getByTestId('invite-link')).not.toHaveText(first);
  const link = (await page.getByTestId('invite-link').textContent())!.trim();
  await page.getByRole('link', { name: 'Foyer', exact: true }).click();
  await expect(page.getByTestId('household-reminder')).toContainText('Invitation valable jusqu’au');
  await page.getByTestId('settings-link').click();

  const context = await browser.newContext({ locale: 'fr-FR' });
  const sam = await context.newPage();
  await sam.goto(first);
  await expect(sam.getByRole('alert')).toContainText("Cette invitation n'est plus valable");

  // Sam opens the new link: the place is ready, the first name prefilled.
  await sam.goto(link);
  const ready = sam.getByTestId('place-ready');
  await expect(ready).toContainText('Votre place est prête');
  await expect(ready).toContainText(`Un mois de budget : ${currentMonthFr()}.`);
  await expect(ready).toContainText(`Vos revenus ${ofMonth(currentMonthFr())} sont déjà saisis.`);
  await sam.getByRole('link', { name: 'Créer mon compte' }).click();
  await expect(sam.getByLabel('Prénom')).toHaveValue('Sami');
  await expect(sam.getByText('Prérempli avec le prénom choisi par Alex.')).toBeVisible();
  await signUp(sam, 'Sam', uniqueEmail('sam'));

  // Sam confirms before joining, with the first name of the account.
  await expect(sam.getByTestId('invite-banner')).toContainText('Alex vous invite');
  await expect(sam.getByLabel('Votre prénom')).toHaveValue('Sam');
  await sam.getByRole('button', { name: 'Rejoindre le foyer' }).click();

  // Sam is in, with the income entered for the place.
  await expect(sam.getByTestId('household-reminder')).toHaveCount(0);
  await openSettings(sam);
  await expect(sam.getByTestId('members')).toContainText('Sam');
  await expect(sam.getByTestId('planned-member')).toHaveCount(0);
  await sam.goto(`/#/month/${monthKeyFromNow(0)}/split`);
  await expect(sam.getByLabel('Revenu de Sam')).toHaveValue('2250,00');
  await expect(card(sam, 'Sam').getByTestId('planned-note')).toHaveCount(0);
  await expect(card(sam, 'Sam').getByTestId('share')).toHaveText(amount('972,00 €'));
  await context.close();

  // On Alex's device, the place and the invitation go away by themselves.
  await expect(page.getByTestId('members')).toContainText('Sam');
  await expect(page.getByTestId('planned-member')).toHaveCount(0);
  await expect(page.getByTestId('invite-card')).toHaveCount(0);
});

test('a place planned in a household with no month nor income yet shows no empty box', async ({
  page,
  browser,
}) => {
  await newHousehold(page, 'Alex');
  await api(page, 'rpc/plan_member', { method: 'POST', body: { p_display_name: 'Sam' } });
  const code = await api<string>(page, 'rpc/create_invite', { method: 'POST', body: {} });

  const context = await browser.newContext({ locale: 'fr-FR' });
  const sam = await context.newPage();
  await sam.goto(page.url().replace(/#.*$/, `#/join/${code}`));
  await expect(sam.getByTestId('invite-banner')).toContainText('Alex vous invite');
  await expect(sam.getByTestId('place-ready')).toHaveCount(0);
  await context.close();
});

test('a household of one plans the second member from the split, or removes the place', async ({
  page,
}) => {
  await newHousehold(page, 'Kim');
  await expect(page.getByTestId('household-reminder')).toContainText(
    'Vous tenez ce budget à deux ?',
  );
  await page.getByRole('button', { name: `+ Commencer ${currentMonthFr()}` }).click();
  await page.getByRole('link', { name: 'Répartition' }).click();

  // Alone: the card offers to plan the second member, and goes once it is.
  const alone = page.getByTestId('alone-card');
  await expect(alone).toContainText('Seul membre du foyer');
  await alone.getByRole('button', { name: 'Prévoir le second membre' }).click();
  const sheet = page.getByRole('dialog', { name: 'Prévoir le second membre' });
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('Champ obligatoire.');
  await sheet.getByLabel('Prénom').fill('Lou');
  await sheet.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(alone).toHaveCount(0);
  await expect(page.getByLabel('Revenu de Lou')).toBeVisible();

  // From the settings, the place is removed: back to the first card.
  await page.goto('/#/household');
  await expect(page.getByTestId('invite-card')).toContainText('Inviter Lou');
  await page.getByRole('button', { name: 'Modifier la place de Lou' }).click();
  await page.getByRole('button', { name: 'Retirer cette place' }).click();
  await expect(page.getByTestId('planned-member')).toHaveCount(0);
  await expect(page.getByTestId('duo-card')).toBeVisible();
});

test('an invitation that expires gives way to a new one', async ({ page }) => {
  await page.clock.install();
  await newHousehold(page, 'Noa');
  await openSettings(page);
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  await expect(page.getByTestId('invite-link')).toBeVisible();
  await page.clock.fastForward('48:01:00');
  await expect(page.getByTestId('invite-link')).toHaveCount(0);
  await expect(page.getByTestId('duo-card')).toBeVisible();
});
