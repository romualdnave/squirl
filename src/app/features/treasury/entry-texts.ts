import { Injectable, inject } from '@angular/core';
import { monthKey, monthName } from '../../budget/month-key';
import { TreasuryEntry } from '../../budget/treasury';
import { Households } from '../../core/households';
import { I18n } from '../../core/i18n/i18n';
import { dayMonth } from '../../ui/dates';

/** How an entry of the treasury reads: on its row, and to a search. */
@Injectable({ providedIn: 'root' })
export class EntryTexts {
  private readonly i18n = inject(I18n);
  private readonly households = inject(Households);

  title(entry: TreasuryEntry): string {
    switch (entry.kind) {
      case 'carry':
        return this.i18n.t(entry.amount < 0 ? 'treasury.overrun' : 'treasury.surplus', {
          month: this.monthOf(entry.monthKey),
        });
      case 'move':
        return entry.move.label;
      case 'opening':
        return this.i18n.t('treasury.opening');
    }
  }

  /** "Retrait · 20 déc. · Alex": what it is, its day and who entered it. */
  details(entry: TreasuryEntry): string {
    const day = entry.date ? dayMonth(entry.date, this.i18n.locale()) : null;
    return [this.nature(entry), day, this.author(entry)].filter(Boolean).join(' · ');
  }

  /** Everything a search looks at, with the month in full and its year. */
  searched(entry: TreasuryEntry): string {
    const month = entry.date ? monthName(entry.date.slice(0, 7), this.i18n.locale()) : null;
    return [this.title(entry), this.nature(entry), this.author(entry), month]
      .filter(Boolean)
      .join(' ');
  }

  private nature(entry: TreasuryEntry): string | null {
    switch (entry.kind) {
      case 'carry':
        return this.i18n.t('treasury.carry');
      case 'move':
        return this.i18n.t(
          entry.move.direction === 'out' ? 'treasury.withdrawal' : 'treasury.deposit',
        );
      case 'opening':
        return null;
    }
  }

  private author(entry: TreasuryEntry): string | null {
    if (entry.kind !== 'move') {
      return null;
    }
    const members = this.households.current()?.members;
    return members?.find((m) => m.userId === entry.move.createdBy)?.displayName ?? null;
  }

  /** The year only shows when it is not the current one. */
  private monthOf(key: string): string {
    return monthName(key, this.i18n.locale(), true).replace(/\s\d{4}$/, (year) =>
      key.slice(0, 4) === monthKey(new Date()).slice(0, 4) ? '' : year,
    );
  }
}
