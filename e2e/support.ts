import { APIRequestContext, expect } from '@playwright/test';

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
