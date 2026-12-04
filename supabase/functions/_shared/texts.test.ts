import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, langOf, payload } from './texts.ts';

const test1 = { id: 1, type: 'test', month: null, data: {}, createdAt: '2026-12-05T08:00:00Z' };

test('the test notification, in each language', () => {
  assert.deepEqual(compose([test1], 'fr'), [
    {
      title: 'Notifications activées',
      body: 'Squirl vous préviendra ici de ce qui se passe dans le foyer.',
      url: '#/profile',
      tag: 'test',
    },
  ]);
  assert.equal(compose([test1], 'en')[0].title, 'Notifications are on');
});

test('the language of a member without one is French', () => {
  assert.equal(langOf(null), 'fr');
  assert.equal(langOf('en'), 'en');
  assert.equal(langOf('de'), 'fr');
});

test('the payload is shown by the service worker and opens the screen on touch', () => {
  const sent = JSON.parse(
    payload({ title: 'T', body: 'B', url: '#/month/2027-01', tag: 'N4:2027-01' }),
  );
  assert.deepEqual(sent, {
    notification: {
      title: 'T',
      body: 'B',
      icon: 'icon-192.png',
      tag: 'N4:2027-01',
      renotify: true,
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: '#/month/2027-01' },
        },
      },
    },
  });
});
