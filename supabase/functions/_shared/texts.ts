// What each notification says, in the recipient's language (spec §12.1 and
// §12.3), and the payload the app's service worker shows (Angular's ngsw
// format). Amounts are in cents.

export type Lang = 'fr' | 'en';

/** What a notification is about; each type fills its own part. Written by the database. */
export interface Data {
  name?: unknown;
  household?: unknown;
  author?: unknown;
  label?: unknown;
  category?: unknown;
  kind?: unknown;
  amount?: unknown;
  line?: unknown;
  receipt?: unknown;
  lines?: unknown;
  budget?: unknown;
  mode?: unknown;
  planned?: unknown;
  share?: unknown;
  coefficient?: unknown;
  before?: unknown;
  paid?: unknown;
  paidOn?: unknown;
  rest?: unknown;
  holderRest?: unknown;
  last?: unknown;
  delta?: unknown;
  treasury?: unknown;
}

/** A notification taken from the outbox, as push_claim returns it. */
export interface Notification {
  id: number;
  type: string;
  /** "2027-01-01", or null. */
  month: string | null;
  data: Data;
  createdAt: string;
}

/** One push message: what the phone shows, and where touching it leads. */
export interface Message {
  title: string;
  body: string;
  /** The app's screen, relative to the app's address: "#/month/2027-01". */
  url: string;
  /** A message replaces the one with the same tag on the device. */
  tag: string;
}

export function langOf(value: string | null | undefined): Lang {
  return value === 'en' ? 'en' : 'fr';
}

/** One event, ready to be shown alone or within a combined message. */
interface Event extends Message {
  /** A sentence that keeps the event's amount, within a combined message. */
  line: string;
  /** Lower is more useful to the recipient: it gives the combined title. */
  rank: number;
  type: string;
  month: string | null;
}

// -----------------------------------------------------------------------------
// Formats
// -----------------------------------------------------------------------------

const locales: Record<Lang, string> = { fr: 'fr-FR', en: 'en-GB' };

/** "1 188,00 €" or "€1,188.00", with a real minus sign. */
export function money(cents: number, lang: Lang): string {
  return new Intl.NumberFormat(locales[lang], { style: 'currency', currency: 'EUR' })
    .format(cents / 100)
    .replace(/[  ]/g, ' ')
    .replace(/-/g, '−');
}

/** "45 %" or "56,47 %". */
function percent(coefficient: number, lang: Lang): string {
  return new Intl.NumberFormat(locales[lang], { style: 'percent', maximumFractionDigits: 2 })
    .format(coefficient)
    .replace(/[  ]/g, ' ');
}

function date(day: string): Date {
  const [year, month, dayOfMonth] = day.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, dayOfMonth));
}

/** "janvier" or "January". */
function monthName(month: string, lang: Lang): string {
  return new Intl.DateTimeFormat(locales[lang], { month: 'long', timeZone: 'UTC' }).format(
    date(month),
  );
}

/** "janvier 2027" or "January 2027". */
function monthYear(month: string, lang: Lang): string {
  return new Intl.DateTimeFormat(locales[lang], {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date(month));
}

/** "2 janv." (French writes the first day "1er"), or "2 Jan". */
function dayMonth(day: string, lang: Lang): string {
  const text = new Intl.DateTimeFormat(locales[lang], {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date(day));
  return lang === 'fr' && date(day).getUTCDate() === 1 ? text.replace(/^1(?=\s)/, '1er') : text;
}

/** Ends with a full stop, once: "le 2 janv." already has one. */
function sentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "2027-01" from "2027-01-01": the month in the app's addresses. */
function key(month: string): string {
  return month.slice(0, 7);
}

/** The operation a month link points at: its line, or its income entry. */
function operation(month: string, data: Data): string {
  const target = data.line
    ? `?line=${encodeURIComponent(str(data.line))}`
    : data.receipt
      ? `?receipt=${encodeURIComponent(str(data.receipt))}`
      : '';
  return `#/month/${key(month)}${target}`;
}

const num = (value: unknown): number => Number(value ?? 0);
const str = (value: unknown): string => String(value ?? '');

// -----------------------------------------------------------------------------
// One event
// -----------------------------------------------------------------------------

function event(n: Notification, lang: Lang): Event {
  const fr = lang === 'fr';
  const d = n.data;
  const month = n.month ?? '';
  const m = month ? monthName(month, lang) : '';
  const my = month ? monthYear(month, lang) : '';
  // The split screen, on the recipient's own card.
  const split = `#/month/${key(month)}/split?member=me`;
  const tag = `${n.type}:${month ? key(month) : ''}`;
  const base = { type: n.type, month: n.month, tag };

  switch (n.type) {
    case 'N1': {
      const title = fr
        ? `${str(d.name)} a rejoint ${str(d.household)}`
        : `${str(d.name)} joined ${str(d.household)}`;
      return {
        ...base,
        rank: 7,
        title,
        body: fr ? 'Vous tenez maintenant le budget à deux.' : 'You now keep the budget together.',
        line: `${title}.`,
        url: '#/home',
      };
    }

    case 'N11': {
      const title = fr ? 'Invitation refusée' : 'Invitation declined';
      return {
        ...base,
        rank: 7,
        title,
        body: fr
          ? `Le lien pour rejoindre ${str(d.household)} a été refusé. Vous pouvez en créer un nouveau.`
          : `The link to join ${str(d.household)} was declined. You can create a new one.`,
        line: fr
          ? `Le lien pour rejoindre ${str(d.household)} a été refusé.`
          : `The link to join ${str(d.household)} was declined.`,
        url: '#/household',
      };
    }

    case 'N3': {
      const amount = money(num(d.amount), lang);
      const kind = str(d.kind);
      const what =
        kind === 'income'
          ? fr
            ? `Rentrée de ${amount}`
            : `Income of ${amount}`
          : kind === 'refund'
            ? fr
              ? `Remboursement de ${amount}`
              : `Refund of ${amount}`
            : amount;
      const body = [what, d.category ? str(d.category) : null, m].filter(Boolean).join(' · ');
      return {
        ...base,
        rank: 6,
        title: fr ? `${str(d.author)} : ${str(d.label)}` : `${str(d.author)}: ${str(d.label)}`,
        body,
        line: fr
          ? `${str(d.author)} : ${str(d.label)}, ${amount}.`
          : `${str(d.author)}: ${str(d.label)}, ${amount}.`,
        url: operation(month, d),
      };
    }

    case 'N4': {
      const lines = num(d.lines);
      const prepared = fr
        ? `Préparé par ${str(d.author)} : ${money(num(d.budget), lang)} de budget, ${lines} ligne${lines > 1 ? 's' : ''}`
        : `Prepared by ${str(d.author)}: ${money(num(d.budget), lang)} budget, ${lines} line${lines === 1 ? '' : 's'}`;
      return {
        ...base,
        rank: 5,
        title: fr ? `${capital(my)} est prêt` : `${my} is ready`,
        body: `${prepared}.`,
        line: fr
          ? `${capital(my)} est prêt : ${money(num(d.budget), lang)} de budget.`
          : `${my} is ready: ${money(num(d.budget), lang)} budget.`,
        url: `#/month/${key(month)}`,
      };
    }

    case 'N5': {
      const planned = d.planned ? str(d.planned) : null;
      const title = planned
        ? fr
          ? `Le revenu de ${planned} pour ${m} ?`
          : `${planned}'s income for ${m}?`
        : fr
          ? `Votre revenu de ${m} ?`
          : `Your income for ${m}?`;
      return {
        ...base,
        rank: 1,
        title,
        body: fr
          ? `Il manque pour calculer la répartition de ${my}.`
          : `It is needed to work out the split for ${my}.`,
        line: planned
          ? fr
            ? `Le revenu de ${planned} pour ${m} manque.`
            : `${planned}'s income for ${m} is missing.`
          : fr
            ? `Votre revenu de ${m} manque.`
            : `Your income for ${m} is missing.`,
        url: planned ? `#/month/${key(month)}/split?member=planned` : split,
      };
    }

    case 'N8':
      return {
        ...base,
        rank: 1,
        title: fr
          ? `${str(d.name)} attend votre revenu de ${m}`
          : `${str(d.name)} is waiting for your income for ${m}`,
        body: fr
          ? `Saisissez-le pour calculer la répartition de ${my}.`
          : `Enter it to work out the split for ${my}.`,
        line: fr
          ? `${str(d.name)} attend votre revenu de ${m}.`
          : `${str(d.name)} is waiting for your income for ${m}.`,
        url: split,
      };

    case 'N6': {
      const share = money(num(d.share), lang);
      return {
        ...base,
        rank: 2,
        title: fr ? `${capital(my)} : votre part est de ${share}` : `${my}: your share is ${share}`,
        body: fr
          ? `${percent(num(d.coefficient), lang)} du budget de ${money(num(d.budget), lang)}. Versez-la, puis marquez-la versée.`
          : `${percent(num(d.coefficient), lang)} of the ${money(num(d.budget), lang)} budget. Pay it, then mark it paid.`,
        line: fr ? `Votre part de ${m} : ${share}.` : `Your share for ${m}: ${share}.`,
        url: split,
      };
    }

    case 'N6+': {
      const share = num(d.share);
      const before = num(d.before);
      const paid = num(d.paid);
      const diff = money(share - before, lang).replace(/^(?!−)/, '+');
      let body = fr
        ? `${money(share, lang)} au lieu de ${money(before, lang)} (${diff}).`
        : `${money(share, lang)} instead of ${money(before, lang)} (${diff}).`;
      if (paid > 0 && share > paid) {
        body += fr
          ? ` Reste à verser : ${money(share - paid, lang)}.`
          : ` Left to pay: ${money(share - paid, lang)}.`;
      }
      return {
        ...base,
        rank: 2,
        title: fr ? `Votre part de ${m} change` : `Your share for ${m} changed`,
        body,
        line: fr
          ? `Votre part de ${m} passe à ${money(share, lang)}.`
          : `Your share for ${m} is now ${money(share, lang)}.`,
        url: split,
      };
    }

    case 'R6': {
      const rest = money(num(d.rest), lang);
      // Part of the share is paid: it rose since.
      const partial = num(d.paid) > 0;
      const closes = d.last
        ? fr
          ? ' Le mois se clôt ce soir.'
          : ' The month closes tonight.'
        : '';
      return {
        ...base,
        rank: 2,
        title: d.last
          ? fr
            ? `Dernier rappel : votre part de ${m}`
            : `Last reminder: your share for ${m}`
          : partial
            ? fr
              ? `Il reste ${rest} à verser pour ${m}`
              : `${rest} left to pay for ${m}`
            : fr
              ? `Votre part de ${m} reste à verser`
              : `Your share for ${m} is still to pay`,
        body:
          (partial
            ? fr
              ? `Votre part a changé : ${rest} à apporter en plus.`
              : `Your share changed: ${rest} more to pay in.`
            : fr
              ? `${rest} à apporter.`
              : `${rest} to pay in.`) +
          closes +
          (fr
            ? ` Touchez pour ${partial ? 'marquer le reste versé' : 'la marquer versée'}.`
            : ` Tap to mark ${partial ? 'the rest' : 'it'} paid.`),
        line: partial
          ? fr
            ? `Il reste ${rest} à verser pour ${m}.`
            : `${rest} left to pay for ${m}.`
          : fr
            ? `Votre part de ${m} reste à verser : ${rest}.`
            : `Your share for ${m} is still to pay: ${rest}.`,
        url: split,
      };
    }

    case 'N9': {
      const rest = money(num(d.rest), lang);
      return {
        ...base,
        rank: 2,
        title: fr
          ? `${str(d.name)} attend votre part de ${m}`
          : `${str(d.name)} is waiting for your share for ${m}`,
        body: fr
          ? `${rest} à apporter. Versez-la, puis marquez-la versée.`
          : `${rest} to pay in. Pay it, then mark it paid.`,
        line: fr
          ? `${str(d.name)} attend votre part de ${m} : ${rest}.`
          : `${str(d.name)} is waiting for your share for ${m}: ${rest}.`,
        url: split,
      };
    }

    case 'N10': {
      const paid = `${money(num(d.amount), lang)} ${fr ? 'le' : 'on'} ${dayMonth(str(d.paidOn), lang)}`;
      return {
        ...base,
        rank: 3,
        title: fr
          ? `${str(d.name)} a marqué votre part de ${m} comme versée`
          : `${str(d.name)} marked your share for ${m} as paid`,
        body: `${sentence(paid)} ${fr ? 'Annulez si ce n’est pas le cas.' : 'Cancel it if it is not.'}`,
        line: fr
          ? `${str(d.name)} a marqué votre part de ${m} comme versée : ${money(num(d.amount), lang)}.`
          : `${str(d.name)} marked your share for ${m} as paid: ${money(num(d.amount), lang)}.`,
        url: split,
      };
    }

    case 'N7': {
      const paid = `${money(num(d.amount), lang)} ${fr ? 'le' : 'on'} ${dayMonth(str(d.paidOn), lang)}`;
      const rest = d.rest == null ? null : num(d.rest);
      let body = sentence(paid);
      if (rest !== null && rest > 0) {
        body += fr
          ? ` Pensez à verser la vôtre : ${money(rest, lang)}.`
          : ` Remember to pay yours: ${money(rest, lang)}.`;
      } else if (rest === 0 && num(d.holderRest) === 0) {
        body += fr ? ` Les deux parts de ${m} sont versées.` : ` Both shares for ${m} are paid.`;
      }
      return {
        ...base,
        rank: 4,
        title: fr
          ? `${str(d.name)} a versé sa part de ${m}`
          : `${str(d.name)} paid their share for ${m}`,
        body,
        line: fr
          ? `${str(d.name)} a versé sa part de ${m} : ${money(num(d.amount), lang)}.`
          : `${str(d.name)} paid their share for ${m}: ${money(num(d.amount), lang)}.`,
        url: `#/month/${key(month)}/split`,
      };
    }

    case 'N2': {
      const delta = num(d.delta);
      const treasury = num(d.treasury);
      const next = monthName(nextMonth(month), lang);
      let body: string;
      if (delta > 0) {
        body = fr
          ? `${money(delta, lang)} économisés en trésorerie. Bravo à vous deux !`
          : `${money(delta, lang)} saved in the treasury. Well done, both of you!`;
      } else if (delta === 0) {
        body = fr
          ? 'Vous avez tenu votre budget. Bravo à vous deux !'
          : 'You kept to your budget. Well done, both of you!';
      } else {
        body = fr
          ? `Vous avez dépassé votre budget de ${money(-delta, lang)}. `
          : `You went over your budget by ${money(-delta, lang)}. `;
        body +=
          treasury >= 0
            ? fr
              ? `Absorbés par la trésorerie, qui reste à ${money(treasury, lang)}.`
              : `The treasury covered it and stands at ${money(treasury, lang)}.`
            : fr
              ? `La trésorerie passe à ${money(treasury, lang)}. Ramenez-la à 0 par un apport ou sur le budget de ${next}.`
              : `The treasury is now ${money(treasury, lang)}. Bring it back to 0 with a contribution or on the ${next} budget.`;
      }
      const title = fr ? `${capital(m)} terminé` : `${m} is over`;
      return {
        ...base,
        rank: 8,
        title,
        body,
        line: `${title}.`,
        url: treasury < 0 ? '#/treasury' : `#/month/${key(month)}`,
      };
    }

    case 'test':
    default:
      return {
        ...base,
        rank: 9,
        tag: 'test',
        title: fr ? 'Notifications activées' : 'Notifications are on',
        body: fr
          ? 'Squirl vous préviendra ici de ce qui se passe dans le foyer.'
          : 'Squirl will tell you here what happens in your household.',
        line: '',
        url: '#/profile',
      };
  }
}

function nextMonth(month: string): string {
  const d = date(month);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/** Several entries of one member's, entered together. */
function entries(notifications: Notification[], lang: Lang): Event {
  const fr = lang === 'fr';
  const last = notifications[notifications.length - 1];
  const month = last.month ?? '';
  const m = monthName(month, lang);
  const author = str(last.data.author);
  const words: Record<string, [string, string]> = fr
    ? {
        expense: ['dépense', 'dépenses'],
        refund: ['remboursement', 'remboursements'],
        income: ['rentrée', 'rentrées'],
      }
    : {
        expense: ['expense', 'expenses'],
        refund: ['refund', 'refunds'],
        income: ['income', 'income'],
      };
  const totals = (['expense', 'refund', 'income'] as const)
    .map((kind) => {
      const these = notifications.filter((n) => str(n.data.kind) === kind);
      const sum = these.reduce((total, n) => total + num(n.data.amount), 0);
      return these.length ? `${words[kind][these.length > 1 ? 1 : 0]} ${money(sum, lang)}` : null;
    })
    .filter((part): part is string => part !== null);
  const count = notifications.length;
  // One operation's line or entry, when they all are on it.
  const targets = new Set(notifications.map((n) => operation(month, n.data)));
  const title = fr
    ? `${author} a saisi ${count} opérations`
    : `${author} entered ${count} transactions`;
  return {
    type: 'N3',
    month: last.month,
    rank: 6,
    tag: `N3:${key(month)}`,
    title,
    body: capital([...totals, m].join(' · ')),
    line: `${title}${fr ? ' :' : ':'} ${totals.join(', ')}.`,
    url: targets.size === 1 ? [...targets][0] : `#/month/${key(month)}`,
  };
}

/** A row of the history of notifications, as the database keeps it (public.notices). */
export interface Notice {
  type: string;
  month: string | null;
  /** The data of the notification, or of each entry sent together, oldest first. */
  entries: Data[];
}

/**
 * What a notice says in the app's list: the same words as on the phone, alone.
 * Null for a type this version does not know.
 */
export function noticeText({ type, month, entries: data }: Notice, lang: Lang): Message | null {
  const all = data.map((d, id) => ({ id, type, month, data: d, createdAt: '' }));
  if (!all.length) {
    return null;
  }
  const told =
    type === 'N3' && all.length > 1 ? entries(all, lang) : event(all[all.length - 1], lang);
  return told.tag === 'test' ? null : strip(told);
}

// -----------------------------------------------------------------------------
// Together
// -----------------------------------------------------------------------------

/** Three events at most in one message (§12.3). */
const MAX = 3;

/**
 * The messages for one recipient's notifications, due together: a single
 * message whose title is the most useful action and whose text keeps every
 * amount. The test notification and the review of the month (N2) leave alone.
 */
export function compose(notifications: Notification[], lang: Lang): Message[] {
  const alone = notifications.filter((n) => n.type === 'test' || n.type === 'N2');
  const rest = notifications.filter((n) => n.type !== 'test' && n.type !== 'N2');

  const events: Event[] = [];
  // A member's entries make one event; any other type, its latest per month.
  const byAuthor = new Map<string, Notification[]>();
  const latest = new Map<string, Notification>();
  for (const n of rest) {
    if (n.type === 'N3') {
      const author = str(n.data.author);
      byAuthor.set(author, [...(byAuthor.get(author) ?? []), n]);
    } else {
      latest.set(`${n.type}:${n.month}`, n);
    }
  }
  for (const group of byAuthor.values()) {
    events.push(group.length === 1 ? event(group[0], lang) : entries(group, lang));
  }
  for (const n of latest.values()) {
    events.push(event(n, lang));
  }
  events.sort((a, b) => a.rank - b.rank);

  const messages: Message[] = alone.map((n) => strip(event(n, lang)));
  for (let i = 0; i < events.length; i += MAX) {
    messages.push(combine(events.slice(i, i + MAX), latest, lang));
  }
  return messages;
}

function strip({ title, body, url, tag }: Event): Message {
  return { title, body, url, tag };
}

function combine(events: Event[], latest: Map<string, Notification>, lang: Lang): Message {
  const fr = lang === 'fr';
  const [first, ...others] = events;
  if (!others.length) {
    return strip(first);
  }

  // A month prepared with what it asks of the recipient (§12.3, screen 48).
  const prepared = others.find((e) => e.type === 'N4' && e.month === first.month);
  if (prepared && (first.type === 'N5' || first.type === 'N6')) {
    const n4 = latest.get(`N4:${prepared.month}`)!;
    const my = capital(monthYear(first.month!, lang));
    const mode = str(n4.data.mode);
    const modeText =
      mode === 'equal' ? '50/50' : mode === 'manual' ? (fr ? 'manuel' : 'manual') : null;
    const lines = num(n4.data.lines);
    const budget = money(num(n4.data.budget), lang);
    const preparedText = fr
      ? `Préparé par ${str(n4.data.author)} : ${budget} de budget, ${lines} ligne${lines > 1 ? 's' : ''}`
      : `Prepared by ${str(n4.data.author)}: ${budget} budget, ${lines} line${lines === 1 ? '' : 's'}`;
    const rest = others.filter((e) => e !== prepared).map((e) => e.line);
    if (first.type === 'N5') {
      return {
        title: fr
          ? `${my} est prêt : votre revenu manque`
          : `${my} is ready: your income is missing`,
        body: [
          `${preparedText}.`,
          fr
            ? 'Saisissez votre revenu pour calculer votre part.'
            : 'Enter your income to work out your share.',
          ...rest,
        ].join(' '),
        url: first.url,
        tag: first.tag,
      };
    }
    const share = money(num(latest.get(`N6:${first.month}`)!.data.share), lang);
    return {
      title: fr
        ? `${my} est prêt : votre part est de ${share}`
        : `${my} is ready: your share is ${share}`,
      body: [
        `${preparedText}${modeText ? `, ${modeText}` : ''}.`,
        fr ? 'Versez votre part, puis marquez-la versée.' : 'Pay your share, then mark it paid.',
        ...rest,
      ].join(' '),
      url: first.url,
      tag: first.tag,
    };
  }

  return {
    title: first.title,
    body: [first.body, ...others.map((e) => e.line)].join(' '),
    url: first.url,
    tag: first.tag,
  };
}

/** The push payload: Angular's service worker shows it and opens `url` on touch. */
export function payload(message: Message): string {
  return JSON.stringify({
    notification: {
      title: message.title,
      body: message.body,
      icon: 'icon-192.png',
      tag: message.tag,
      renotify: true,
      data: {
        onActionClick: {
          default: { operation: 'navigateLastFocusedOrOpen', url: message.url },
        },
      },
    },
  });
}
