// The sender: called every minute by pg_cron (see the push migration) and by
// the app after asking for a test notification. It takes the notifications
// due, writes them in each recipient's language and sends them to their
// devices. Calling it more often only sends sooner: it takes no input.
import { compose, langOf, payload, type Notification } from '../_shared/texts.ts';
import { generateKeys, sendPush, type PushKeys } from '../_shared/webpush.ts';

interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

interface Batch {
  user_id: string;
  lang: string;
  subscriptions: Device[];
  notifications: Notification[];
}

// A contact for the push services, required by Apple's.
const subject = Deno.env.get('PUSH_SUBJECT') ?? 'https://romualdnave.github.io/squirl/';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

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

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: cors });
  }
  try {
    const pushKeys = await keys();
    const batches = await rpc<Batch[]>('push_claim');

    let sent = 0;
    const gone = new Set<string>();
    for (const batch of batches ?? []) {
      for (const message of compose(batch.notifications, langOf(batch.lang))) {
        const body = payload(message);
        await Promise.all(
          batch.subscriptions.map(async (device) => {
            try {
              const status = await sendPush(device, body, pushKeys, subject);
              if (status === 404 || status === 410) {
                gone.add(device.id);
              } else if (status < 300) {
                sent++;
              } else {
                console.error(`push service answered ${status}`);
              }
            } catch (failure) {
              console.error('push failed', failure);
            }
          }),
        );
      }
    }
    if (gone.size > 0) {
      await rpc('push_forget', { p_ids: [...gone] });
    }
    return Response.json({ sent, gone: gone.size }, { headers: cors });
  } catch (failure) {
    console.error(failure);
    return Response.json({ error: String(failure) }, { status: 500, headers: cors });
  }
});
