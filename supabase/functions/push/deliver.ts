// Delivers what the database handed over. Kept apart from index.ts so that it
// runs under Node tests.
import { compose, langOf, payload, type Notification } from '../_shared/texts.ts';

export interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** One recipient's notifications, due together. */
export interface Batch {
  user_id: string;
  lang: string;
  subscriptions: Device[];
  notifications: Notification[];
}

/** How many recipients are served at the same time. */
const together = 10;

/**
 * Sends each recipient's messages to their devices with `push`, which returns
 * the push service's status. The notifications are already marked as sent, so a
 * recipient or a device that fails is logged and never holds the others back.
 * Returns how many messages were accepted and the devices that no longer exist.
 */
export async function deliver(
  batches: Batch[],
  push: (device: Device, body: string) => Promise<number>,
  log: (...failure: unknown[]) => void = console.error,
): Promise<{ sent: number; gone: string[] }> {
  let sent = 0;
  const gone = new Set<string>();

  const serve = async (batch: Batch) => {
    try {
      for (const message of compose(batch.notifications, langOf(batch.lang))) {
        const body = payload(message);
        await Promise.all(
          batch.subscriptions.map(async (device) => {
            try {
              const status = await push(device, body);
              if (status === 404 || status === 410) {
                gone.add(device.id);
              } else if (status >= 200 && status < 300) {
                sent++;
              } else {
                log(`push service answered ${status}`);
              }
            } catch (failure) {
              log('push failed', failure);
            }
          }),
        );
      }
    } catch (failure) {
      log('batch failed', failure);
    }
  };

  const waiting = [...batches];
  const worker = async () => {
    for (let batch = waiting.shift(); batch; batch = waiting.shift()) {
      await serve(batch);
    }
  };
  await Promise.all(Array.from({ length: together }, worker));
  return { sent, gone: [...gone] };
}
