import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compose, langOf, money, noticeText, payload, type Notification } from './texts.ts';

let id = 0;
const n = (
  type: string,
  data: Record<string, unknown> = {},
  month: string | null = '2027-01-01',
): Notification => ({
  id: ++id,
  type,
  month,
  data,
  createdAt: '2026-12-28T10:00:00Z',
});

const one = (notification: Notification, lang: 'fr' | 'en' = 'fr') => {
  const messages = compose([notification], lang);
  assert.equal(messages.length, 1);
  return messages[0];
};

test('the test notification, in each language', () => {
  assert.deepEqual(compose([n('test', {}, null)], 'fr'), [
    {
      title: 'Notifications activées',
      body: 'Squirl vous préviendra ici de ce qui se passe dans le foyer.',
      url: '#/profile',
      tag: 'test',
    },
  ]);
  assert.equal(compose([n('test', {}, null)], 'en')[0].title, 'Notifications are on');
});

test('the language of a member without one is French', () => {
  assert.equal(langOf(null), 'fr');
  assert.equal(langOf('en'), 'en');
  assert.equal(langOf('de'), 'fr');
});

test('amounts in the recipient’s format', () => {
  assert.equal(money(118800, 'fr'), '1 188,00 €');
  assert.equal(money(118800, 'en'), '€1,188.00');
  assert.equal(money(-4520, 'fr'), '−45,20 €');
});

test('N1: a member joins', () => {
  assert.deepEqual(one(n('N1', { name: 'Sam', household: 'Notre foyer' }, null)), {
    title: 'Sam a rejoint Notre foyer',
    body: 'Vous tenez maintenant le budget à deux.',
    url: '#/home',
    tag: 'N1:',
  });
});

test('N11: the invited person declines, in each language', () => {
  const declined = n('N11', { household: 'Foyer Alex' }, null);
  assert.deepEqual(one(declined), {
    title: 'Invitation refusée',
    body: 'Le lien pour rejoindre Foyer Alex a été refusé. Vous pouvez en créer un nouveau.',
    url: '#/household',
    tag: 'N11:',
  });
  assert.deepEqual(one(declined, 'en'), {
    title: 'Invitation declined',
    body: 'The link to join Foyer Alex was declined. You can create a new one.',
    url: '#/household',
    tag: 'N11:',
  });
});

test('N3: one entry, then several of one member’s', () => {
  assert.deepEqual(
    one(
      n('N3', {
        author: 'Sam',
        kind: 'expense',
        amount: 8420,
        label: 'Courses',
        category: 'Vie courante',
      }),
    ),
    {
      title: 'Sam : Courses',
      body: '84,20 € · Vie courante · janvier',
      url: '#/month/2027-01',
      tag: 'N3:2027-01',
    },
  );
  assert.equal(
    one(n('N3', { author: 'Sam', kind: 'income', amount: 30000, label: 'Mutuelle' })).body,
    'Rentrée de 300,00 € · janvier',
  );
  const [grouped] = compose(
    [
      n('N3', { author: 'Sam', kind: 'expense', amount: 20000, label: 'Courses' }),
      n('N3', { author: 'Sam', kind: 'expense', amount: 4530, label: 'Pharmacie' }),
      n('N3', { author: 'Sam', kind: 'refund', amount: 1800, label: 'Courses' }),
    ],
    'fr',
  );
  assert.deepEqual(grouped, {
    title: 'Sam a saisi 3 opérations',
    body: 'Dépenses 245,30 € · remboursement 18,00 € · janvier',
    url: '#/month/2027-01',
    tag: 'N3:2027-01',
  });
});

test('N3 opens the month on the operation’s line or income entry', () => {
  const expense = { author: 'Sam', kind: 'expense', amount: 100, label: 'Courses' };
  assert.equal(one(n('N3', { ...expense, line: 'l-1' })).url, '#/month/2027-01?line=l-1');
  assert.equal(
    one(n('N3', { author: 'Sam', kind: 'income', amount: 100, label: 'Mutuelle', receipt: 'r-1' }))
      .url,
    '#/month/2027-01?receipt=r-1',
  );
  // Several operations: on their line when they share it, else on the month.
  const url = (...lines: string[]) =>
    compose(
      lines.map((line) => n('N3', { ...expense, line })),
      'fr',
    )[0].url;
  assert.equal(url('l-1', 'l-1'), '#/month/2027-01?line=l-1');
  assert.equal(url('l-1', 'l-2'), '#/month/2027-01');
});

test('N4: a month is prepared', () => {
  assert.deepEqual(one(n('N4', { author: 'Sam', budget: 216000, lines: 24, mode: 'prorata' })), {
    title: 'Janvier 2027 est prêt',
    body: 'Préparé par Sam : 2 160,00 € de budget, 24 lignes.',
    url: '#/month/2027-01',
    tag: 'N4:2027-01',
  });
  assert.equal(
    one(n('N4', { author: 'Sam', budget: 216000, lines: 1 }), 'en').body,
    'Prepared by Sam: €2,160.00 budget, 1 line.',
  );
});

test('N5: an income is missing, the member’s own or a planned member’s', () => {
  assert.deepEqual(one(n('N5')), {
    title: 'Votre revenu de janvier ?',
    body: 'Il manque pour calculer la répartition de janvier 2027.',
    url: '#/month/2027-01/split?member=me',
    tag: 'N5:2027-01',
  });
  assert.equal(one(n('N5', { planned: 'Sam' })).title, 'Le revenu de Sam pour janvier ?');
  // It opens on the card of the member whose income is missing.
  assert.equal(one(n('N5', { planned: 'Sam' })).url, '#/month/2027-01/split?member=planned');
});

test('N6, N6+ and R6: the member’s share', () => {
  assert.deepEqual(one(n('N6', { share: 97200, coefficient: 0.45, budget: 216000 })), {
    title: 'Janvier 2027 : votre part est de 972,00 €',
    body: '45 % du budget de 2 160,00 €. Versez-la, puis marquez-la versée.',
    url: '#/month/2027-01/split?member=me',
    tag: 'N6:2027-01',
  });
  assert.equal(
    one(n('N6+', { before: 97200, share: 99450, paid: 0 })).body,
    '994,50 € au lieu de 972,00 € (+22,50 €).',
  );
  assert.equal(
    one(n('N6+', { before: 97200, share: 99450, paid: 97200 })).body,
    '994,50 € au lieu de 972,00 € (+22,50 €). Reste à verser : 22,50 €.',
  );
  assert.equal(
    one(n('N6+', { before: 97200, share: 95850, paid: 0 })).body,
    '958,50 € au lieu de 972,00 € (−13,50 €).',
  );
  assert.deepEqual(one(n('R6', { rest: 97200, last: false })), {
    title: 'Votre part de janvier reste à verser',
    body: '972,00 € à apporter. Touchez pour la marquer versée.',
    url: '#/month/2027-01/split?member=me',
    tag: 'R6:2027-01',
  });
  assert.equal(
    one(n('R6', { rest: 97200, last: true })).title,
    'Dernier rappel : votre part de janvier',
  );
  assert.equal(
    one(n('R6', { rest: 97200, last: true })).body,
    '972,00 € à apporter. Le mois se clôt ce soir. Touchez pour la marquer versée.',
  );
  assert.deepEqual(one(n('R6', { rest: 5495, paid: 118955, last: false })), {
    title: 'Il reste 54,95 € à verser pour janvier',
    body: 'Votre part a changé : 54,95 € à apporter en plus. Touchez pour marquer le reste versé.',
    url: '#/month/2027-01/split?member=me',
    tag: 'R6:2027-01',
  });
  assert.equal(
    one(n('R6', { rest: 5495, paid: 118955, last: true }), 'en').body,
    'Your share changed: €54.95 more to pay in. The month closes tonight. Tap to mark the rest paid.',
  );
});

test('N7 and N10: a share marked paid', () => {
  const paid = { name: 'Sam', amount: 97200, paidOn: '2027-01-02' };
  assert.deepEqual(one(n('N7', { ...paid, rest: 118800, holderRest: 0 })), {
    title: 'Sam a versé sa part de janvier',
    body: '972,00 € le 2 janv. Pensez à verser la vôtre : 1 188,00 €.',
    url: '#/month/2027-01/split',
    tag: 'N7:2027-01',
  });
  assert.equal(
    one(n('N7', { ...paid, rest: 0, holderRest: 0 })).body,
    '972,00 € le 2 janv. Les deux parts de janvier sont versées.',
  );
  assert.equal(
    one(n('N7', { ...paid, paidOn: '2027-01-01', rest: null })).body,
    '972,00 € le 1er janv.',
  );
  assert.deepEqual(one(n('N10', paid)), {
    title: 'Sam a marqué votre part de janvier comme versée',
    body: '972,00 € le 2 janv. Annulez si ce n’est pas le cas.',
    url: '#/month/2027-01/split?member=me',
    tag: 'N10:2027-01',
  });
  assert.equal(one(n('N10', paid), 'en').body, '€972.00 on 2 Jan. Cancel it if it is not.');
});

test('N8 and N9: the other member asks', () => {
  assert.deepEqual(one(n('N8', { name: 'Alex' })), {
    title: 'Alex attend votre revenu de janvier',
    body: 'Saisissez-le pour calculer la répartition de janvier 2027.',
    url: '#/month/2027-01/split?member=me',
    tag: 'N8:2027-01',
  });
  assert.deepEqual(one(n('N9', { name: 'Alex', rest: 97200 })), {
    title: 'Alex attend votre part de janvier',
    body: '972,00 € à apporter. Versez-la, puis marquez-la versée.',
    url: '#/month/2027-01/split?member=me',
    tag: 'N9:2027-01',
  });
});

test('N2: the review of the month, in each case', () => {
  const dec = (delta: number, treasury: number) => one(n('N2', { delta, treasury }, '2026-12-01'));
  assert.deepEqual(dec(18240, 130050), {
    title: 'Décembre terminé',
    body: '182,40 € économisés en trésorerie. Bravo à vous deux !',
    url: '#/month/2026-12',
    tag: 'N2:2026-12',
  });
  assert.equal(dec(0, 100000).body, 'Vous avez tenu votre budget. Bravo à vous deux !');
  assert.equal(
    dec(-6430, 111810).body,
    'Vous avez dépassé votre budget de 64,30 €. Absorbés par la trésorerie, qui reste à 1 118,10 €.',
  );
  const negative = dec(-6430, -4520);
  assert.equal(
    negative.body,
    'Vous avez dépassé votre budget de 64,30 €. La trésorerie passe à −45,20 €. Ramenez-la à 0 par un apport ou sur le budget de janvier.',
  );
  assert.equal(negative.url, '#/treasury');
  assert.equal(dec(18240, 130050).title, 'Décembre terminé');
});

test('a month prepared with the income it needs: one message', () => {
  const messages = compose(
    [n('N4', { author: 'Alex', budget: 216000, lines: 24, mode: 'prorata' }), n('N5')],
    'fr',
  );
  assert.deepEqual(messages, [
    {
      title: 'Janvier 2027 est prêt : votre revenu manque',
      body: 'Préparé par Alex : 2 160,00 € de budget, 24 lignes. Saisissez votre revenu pour calculer votre part.',
      url: '#/month/2027-01/split?member=me',
      tag: 'N5:2027-01',
    },
  ]);
});

test('a month prepared with the share it asks: one message', () => {
  const messages = compose(
    [
      n('N4', { author: 'Alex', budget: 216000, lines: 24, mode: 'equal' }),
      n('N6', { share: 108000, coefficient: 0.5, budget: 216000 }),
    ],
    'fr',
  );
  assert.deepEqual(messages, [
    {
      title: 'Janvier 2027 est prêt : votre part est de 1 080,00 €',
      body: 'Préparé par Alex : 2 160,00 € de budget, 24 lignes, 50/50. Versez votre part, puis marquez-la versée.',
      url: '#/month/2027-01/split?member=me',
      tag: 'N6:2027-01',
    },
  ]);
});

test('other events together: the most useful one gives the title, every amount stays', () => {
  const [message] = compose(
    [
      n('N3', {
        author: 'Sam',
        kind: 'expense',
        amount: 8420,
        label: 'Courses',
        category: 'Vie courante',
      }),
      n('N7', { name: 'Sam', amount: 97200, paidOn: '2027-01-02', rest: 118800, holderRest: 0 }),
      n('R6', { rest: 118800, last: false }),
    ],
    'fr',
  );
  assert.deepEqual(message, {
    title: 'Votre part de janvier reste à verser',
    body:
      '1 188,00 € à apporter. Touchez pour la marquer versée. ' +
      'Sam a versé sa part de janvier : 972,00 €. Sam : Courses, 84,20 €.',
    url: '#/month/2027-01/split?member=me',
    tag: 'R6:2027-01',
  });
});

test('three events at most in one message; the review and the test leave alone', () => {
  const messages = compose(
    [
      n('N1', { name: 'Sam', household: 'Notre foyer' }, null),
      n('N3', { author: 'Sam', kind: 'expense', amount: 100, label: 'A' }),
      n('N7', { name: 'Sam', amount: 100, paidOn: '2027-01-02' }),
      n('N10', { name: 'Sam', amount: 100, paidOn: '2027-01-02' }),
      n('N2', { delta: 0, treasury: 0 }, '2026-12-01'),
      n('test', {}, null),
    ],
    'fr',
  );
  assert.deepEqual(
    messages.map((m) => m.tag),
    ['N2:2026-12', 'test', 'N10:2027-01', 'N1:'],
  );
  assert.equal(messages[2].body.split('Sam').length - 1, 2, 'N10, then N7 and N3 in its text');
});

test('English texts', () => {
  assert.equal(
    one(n('N6', { share: 97200, coefficient: 0.45, budget: 216000 }), 'en').title,
    'January 2027: your share is €972.00',
  );
  assert.equal(
    one(n('N2', { delta: 18240, treasury: 1 }, '2026-12-01'), 'en').title,
    'December is over',
  );
  assert.equal(
    one(n('N3', { author: 'Sam', kind: 'refund', amount: 1800, label: 'Courses' }), 'en').body,
    'Refund of €18.00 · January',
  );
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

test('the list says each notice as the phone did, alone', () => {
  const share = { share: 146202, budget: 258900, coefficient: 0.5647 };
  assert.deepEqual(
    noticeText({ type: 'N6', month: '2027-01-01', entries: [share] }, 'fr'),
    one(n('N6', share)),
  );
  const bread = { author: 'Sam', label: 'Pain', amount: 300, kind: 'expense', line: 'l1' };
  assert.deepEqual(
    noticeText({ type: 'N3', month: '2027-01-01', entries: [bread] }, 'en'),
    one(n('N3', bread), 'en'),
  );
  const several = noticeText({ type: 'N3', month: '2027-01-01', entries: [bread, bread] }, 'fr')!;
  assert.equal(several.title, 'Sam a saisi 2 opérations');
  assert.equal(several.url, '#/month/2027-01?line=l1');
});

test('the list leaves out what this version cannot tell', () => {
  assert.equal(noticeText({ type: 'N99', month: null, entries: [{}] }, 'fr'), null);
  assert.equal(noticeText({ type: 'N3', month: '2027-01-01', entries: [] }, 'fr'), null);
});
