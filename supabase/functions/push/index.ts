// The sender: called by the database every minute (pg_cron) and right after a
// test notification, with a secret only the database and this function know
// (see the push_secret migration). It takes the notifications due, writes them
// in each recipient's language and sends them to their devices. Calling it
// more often only sends sooner: it takes no input.
import { generateKeys, sendPush, type PushKeys } from '../_shared/webpush.ts';
import { deliver, type Batch } from './deliver.ts';
import { handle } from './handler.ts';

// A contact for the push services, required by Apple's.
const subject = Deno.env.get('PUSH_SUBJECT') ?? 'https://romualdnave.github.io/squirl/';

const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

/** Calls a database function as the service role (no dependency to download). */
async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: key,
      // A legacy service role key is a JWT; the newer secret keys go in apikey only.
      ...(key.split('.').length === 3 ? { Authorization: `Bearer ${key}` } : {}),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${name}: ${response.status} ${text}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** The key pair, generated and stored the first time. */
async function keys(): Promise<PushKeys> {
  const read = async () => {
    const rows = await rpc<{ public_key: string; private_key: JsonWebKey }[]>('push_keys');
    const row = rows[0];
    return row ? { publicKey: row.public_key, privateKey: row.private_key } : null;
  };
  const stored = await read();
  if (stored) return stored;
  const fresh = await generateKeys();
  await rpc('store_push_keys', {
    p_public_key: fresh.publicKey,
    p_private_key: fresh.privateKey,
  });
  return (await read())!;
}

/** Sends the notifications due. */
async function send(): Promise<Record<string, unknown>> {
  const pushKeys = await keys();
  const batches = await rpc<Batch[]>('push_claim');
  const { sent, gone } = await deliver(batches ?? [], (device, body) =>
    sendPush(device, body, pushKeys, subject),
  );
  if (gone.length > 0) {
    await rpc('push_forget', { p_ids: gone });
  }
  return { sent, gone: gone.length };
}

Deno.serve((request) => handle(request, Deno.env.get('PUSH_SECRET'), send));
