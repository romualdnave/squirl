import { APIRequestContext, Page, expect } from '@playwright/test';

const mailpit = process.env['MAILPIT_URL'] ?? 'http://127.0.0.1:54324';

/** A fresh address for each run, so tests never collide with older accounts. */
export function uniqueEmail(name: string): string {
  return `${name}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
}

interface MailpitMessage {
  ID: string;
}

async function messages(request: APIRequestContext, to: string): Promise<MailpitMessage[]> {
  const search = await request.get(`${mailpit}/api/v1/search`, {
    params: { query: `to:"${to}"` },
  });
  return ((await search.json()) as { messages: MailpitMessage[] }).messages;
}

/**
 * Watches the mailbox of an address in the local Supabase stack's mail catcher
 * (Mailpit). Call it before the action that sends an email, then `code()`
 * returns the 6-digit code of the first email that arrived after that.
 */
export async function inbox(request: APIRequestContext, to: string) {
  const seen = new Set((await messages(request, to)).map((m) => m.ID));
  return {
    async code(): Promise<string> {
      let code = '';
      await expect
        .poll(
          async () => {
            const fresh = (await messages(request, to)).find((m) => !seen.has(m.ID));
            if (!fresh) {
              return '';
            }
            const message = await request.get(`${mailpit}/api/v1/message/${fresh.ID}`);
            const { Text, HTML } = (await message.json()) as { Text: string; HTML: string };
            code = /\b(\d{6})\b/.exec(Text || HTML)?.[1] ?? '';
            return code;
          },
          { timeout: 20_000, message: `no code emailed to ${to}` },
        )
        .not.toBe('');
      return code;
    },
  };
}

export const password = 'correct horse battery';

/** Signs up through the interface, confirming with the emailed code. */
export async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.getByLabel('Prénom').fill(name);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  const mail = await inbox(page.request, email);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifiez votre e-mail' })).toBeVisible();
  await page.getByLabel('Code reçu par e-mail').fill(await mail.code());
  await page.getByRole('button', { name: 'Valider' }).click();
}

/** A new account with its own household, on the household home (French interface). */
export async function newHousehold(page: Page, name: string): Promise<void> {
  await page.goto('/#/signup');
  await signUp(page, name, uniqueEmail(name.toLowerCase()));
  await page.getByRole('link', { name: 'Créer un foyer' }).click();
  await page.getByRole('button', { name: 'Créer le foyer' }).click();
  await expect(page.getByTestId('household-name')).toHaveText(`Foyer ${name}`);
}

/** "décembre 2026" for the current month, as the French interface writes it. */
export function currentMonthFr(capitalized = false): string {
  const text = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(),
  );
  return capitalized ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}
