import { APIRequestContext, Browser, Page, expect } from '@playwright/test';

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

/** Signs up through the interface, confirming with the emailed code (sent at its 6th digit). */
export async function signUp(page: Page, name: string, email: string): Promise<void> {
  await page.getByLabel('Prénom').fill(name);
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.getByLabel('Mot de passe').fill(password);
  const mail = await inbox(page.request, email);
  await page.getByRole('button', { name: 'Créer mon compte' }).click();
  await expect(page.getByRole('heading', { name: 'Vérifiez votre e-mail' })).toBeVisible();
  await page.getByLabel('Code reçu par e-mail').fill(await mail.code());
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

/** Opens the household settings from the cog next to the household name. */
export async function openSettings(page: Page): Promise<void> {
  await page.getByTestId('settings-link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages du foyer');
}

/** Back from the household settings to the household home. */
export async function backHome(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Retour : Foyer' }).click();
  await expect(page.getByTestId('household-name')).toBeVisible();
}

/**
 * Invites a second member from the household settings on `page`; they sign up
 * from the link on another device. The settings list them as soon as they
 * have joined, then `page` goes back home. Returns their page, on the
 * household home.
 */
export async function joinAs(page: Page, browser: Browser, name: string): Promise<Page> {
  await openSettings(page);
  await page.getByRole('button', { name: 'L’inviter maintenant' }).click();
  const link = (await page.getByTestId('invite-link').textContent())!.trim();
  const context = await browser.newContext({ locale: 'fr-FR' });
  const other = await context.newPage();
  await other.goto(link);
  await other.getByRole('link', { name: 'Créer mon compte' }).click();
  await signUp(other, name, uniqueEmail(name.toLowerCase()));
  await other.getByRole('button', { name: 'Rejoindre le foyer' }).click();
  await expect(other.getByTestId('household-name')).toBeVisible();
  await expect(page.getByTestId('members')).toContainText(name);
  await expect(page.getByTestId('invite-card')).toHaveCount(0);
  await backHome(page);
  await expect(page.getByTestId('household-reminder')).toHaveCount(0);
  return other;
}

/** A month key such as "2026-12", `offset` months from the current one. */
export function monthKeyFromNow(offset = 0): string {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** A month that is always closed: two months ago (a month closes on the 5th of the next one). */
export const closedMonth = () => monthKeyFromNow(-2);

/**
 * Calls the database API as the user signed in on `page`, or, with `admin`,
 * with the local stack's service role: it bypasses row level security, to set
 * up a month that is already closed.
 */
export async function api<T>(
  page: Page,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    admin?: boolean;
  } = {},
): Promise<T> {
  const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
  if (options.admin) {
    expect(serviceKey, 'SUPABASE_SERVICE_ROLE_KEY is set').toBeTruthy();
  }
  const token = options.admin
    ? serviceKey
    : await page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
        return key
          ? (JSON.parse(localStorage.getItem(key)!) as { access_token: string }).access_token
          : null;
      });
  expect(token, 'signed in').toBeTruthy();
  const url = process.env['SUPABASE_URL'] ?? 'http://127.0.0.1:54321';
  const response = await page.request.fetch(`${url}/rest/v1/${path}`, {
    method: options.method ?? 'GET',
    data: options.body,
    headers: {
      apikey: (options.admin ? serviceKey : process.env['SUPABASE_ANON_KEY']) ?? '',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...options.headers,
    },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** "de mai" or "d’octobre": French elision before a month name. */
export function ofMonth(name: string): string {
  return /^(avril|août|octobre)/i.test(name) ? `d’${name}` : `de ${name}`;
}

/** The kinds of line, by their French name, as the "Type" list knows them. */
export const kinds: Record<string, string> = {
  Charge: 'charge',
  Enveloppe: 'envelope',
  Épargne: 'saving',
  Cagnotte: 'pot',
};
