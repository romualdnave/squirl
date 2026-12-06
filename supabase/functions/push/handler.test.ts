import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, secretHeader } from './handler.ts';

const call = (headers: Record<string, string> = {}) =>
  new Request('http://localhost/functions/v1/push', { method: 'POST', headers, body: '{}' });

test('the sender refuses a call without the secret, and does not run', async () => {
  let runs = 0;
  const run = async () => {
    runs++;
    return { sent: 0 };
  };
  for (const [request, secret] of [
    [call(), 'secret'],
    [call({ [secretHeader]: 'wrong!' }), 'secret'],
    [call({ [secretHeader]: 'secre' }), 'secret'],
    // No secret configured: nobody gets in.
    [call({ [secretHeader]: '' }), undefined],
    [call({ [secretHeader]: 'anything' }), ''],
  ] as const) {
    const response = await handle(request, secret, run);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'unauthorized' });
  }
  assert.equal(runs, 0);
});

test('the sender runs with the secret', async () => {
  const response = await handle(call({ [secretHeader]: 'secret' }), 'secret', async () => ({
    sent: 2,
    gone: 0,
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: 2, gone: 0 });
});

test('a failure is logged, not returned', async () => {
  const logged: unknown[] = [];
  const response = await handle(
    call({ [secretHeader]: 'secret' }),
    'secret',
    async () => {
      throw new Error('push_claim: 500 internal details');
    },
    (failure) => logged.push(failure),
  );
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'failed' });
  assert.equal(logged.length, 1);
});
