import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deliver, type Batch } from './deliver.ts';

const batch = (user: string, data: Record<string, unknown> = {}, type = 'test'): Batch => ({
  user_id: user,
  lang: 'fr',
  subscriptions: [
    { id: user, endpoint: `https://fcm.googleapis.com/${user}`, p256dh: '', auth: '' },
  ],
  notifications: [{ id: 1, type, month: '2027-01-01', data, createdAt: '2027-01-01T00:00:00Z' }],
});

test('counts what was accepted and reports the devices that are gone', async () => {
  const statuses: Record<string, number> = { a: 201, b: 410, c: 404, d: 500, e: 302 };
  const logged: unknown[] = [];
  const result = await deliver(
    Object.keys(statuses).map((user) => batch(user)),
    async (device) => statuses[device.id],
    (...failure) => logged.push(failure),
  );
  assert.equal(result.sent, 1);
  assert.deepEqual(result.gone.sort(), ['b', 'c']);
  assert.equal(logged.length, 2);
});

test('a recipient whose message cannot be written does not stop the others', async () => {
  const served: string[] = [];
  const result = await deliver(
    [batch('broken', { name: 'A', amount: 100, paidOn: 'infinity' }, 'N7'), batch('fine')],
    async (device) => {
      served.push(device.id);
      return 201;
    },
    () => undefined,
  );
  assert.deepEqual(served, ['fine']);
  assert.equal(result.sent, 1);
});

test('a slow push service does not hold the other recipients back', async () => {
  const served: string[] = [];
  let release = () => {};
  const slow = new Promise<number>((resolve) => (release = () => resolve(201)));
  const done = deliver([batch('slow'), batch('b'), batch('c')], (device) => {
    if (device.id === 'slow') return slow;
    served.push(device.id);
    return Promise.resolve(201);
  });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(served, ['b', 'c']);
  release();
  assert.equal((await done).sent, 3);
});
