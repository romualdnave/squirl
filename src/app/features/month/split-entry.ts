import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { monthOnly } from '../../budget/month-key';
import { ShareEntry } from '../../budget/share-entry';
import { Auth } from '../../core/auth';
import { I18n, TranslatePipe, elidesBefore } from '../../core/i18n/i18n';
import { formatCents } from '../../core/money';

/**
 * The way from a month to its split: a banner while the split asks for
 * something, else a discreet row for the foot of the figures' card.
 */
@Component({
  selector: 'sq-split-entry',
  imports: [RouterLink, TranslatePipe],
  template: `
    <a
      [class]="ask() ? 'ask appear' : 'entry'"
      [routerLink]="['/month', month(), 'split']"
      data-testid="split-entry"
    >
      @if (ask(); as ask) {
        <span>
          <b>{{ ask.title }}</b>
          <small>{{ ask.detail }}</small>
        </span>
      } @else if (entry().state === 'paid') {
        <b aria-hidden="true">✓</b><span>{{ 'entry.paid' | t }}</span>
      } @else {
        <span>{{ 'month.split' | t }}</span>
      }
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </a>
  `,
  styles: `
    :host {
      display: block;
    }
    /* The way to the split: discreet, or asking for something. */
    .entry {
      display: flex;
      align-items: center;
      gap: 6px;
      min-height: 45px;
      margin-top: 12px;
      border-top: 1px solid var(--line-soft);
      color: var(--muted);
      font-size: 14px;
      text-decoration: none;
    }
    .entry span,
    .ask span {
      flex: 1;
      min-width: 0;
    }
    .entry b {
      color: var(--pen-dark);
    }
    .entry svg,
    .ask svg {
      flex: none;
    }
    .ask {
      display: flex;
      align-items: center;
      gap: 12px;
      min-height: 61px;
      margin-top: 10px;
      padding: 10px 14px 10px 16px;
      border-radius: 14px;
      background: var(--warn-soft);
      color: var(--warn);
      text-decoration: none;
    }
    .ask b,
    .ask small {
      display: block;
      line-height: 1.4;
    }
    .ask b {
      color: var(--ink);
    }
    .ask small {
      font-size: 13px;
    }
  `,
})
export class SplitEntry {
  private readonly i18n = inject(I18n);
  private readonly auth = inject(Auth);

  /** The month's key, "2026-12". */
  readonly month = input.required<string>();
  readonly entry = input.required<ShareEntry>();
  readonly members = input.required<{ userId: string; displayName: string }[]>();

  /** The words of what the split asks for. */
  protected readonly ask = computed(() => this.words());

  private words(): { title: string; detail: string } | null {
    const t = this.i18n.t.bind(this.i18n);
    const eur = (cents: number) => formatCents(cents, this.i18n.locale(), { currency: true });
    const me = this.auth.user()?.id;
    const name = this.members().find((m) => m.userId !== me)?.displayName ?? '';
    // French only: "d’Alex", "de Sam".
    const of = elidesBefore(name) ? `d’${name}` : `de ${name}`;
    const entry = this.entry();
    switch (entry.state) {
      case 'incomplete': {
        const [only] = entry.missing;
        const title =
          entry.mode === 'manual'
            ? t('entry.manual')
            : entry.missing.length !== 1
              ? t('entry.incomes')
              : only === me
                ? t('entry.incomeMine')
                : t('entry.incomeOther', { name, of });
        return {
          title,
          detail: t('entry.why', { month: monthOnly(this.month(), this.i18n.locale()) }),
        };
      }
      case 'due': {
        const [first] = entry.rests;
        const detail =
          entry.rests.length === 1
            ? t(first.userId === me ? 'entry.dueMine' : 'entry.dueOther', { name, of })
            : [...entry.rests]
                .sort((a, b) => Number(b.userId === me) - Number(a.userId === me))
                .map((r) => `${r.userId === me ? t('entry.you') : name} ${eur(r.rest)}`)
                .join(' · ');
        return { title: t('entry.due', { amount: eur(entry.amount) }), detail };
      }
      case 'over':
        return {
          title: t('entry.over', { amount: eur(entry.amount) }),
          detail: t('entry.overHint'),
        };
      default:
        return null;
    }
  }
}
