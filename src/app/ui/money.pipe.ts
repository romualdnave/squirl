import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18n } from '../core/i18n/i18n';
import { formatCents } from '../core/money';

/**
 * `{{ cents | money }}` → "1 234,56 €"; `{{ cents | money: 'signed' }}` → "+1 234,56 €";
 * `{{ cents | money: 'round' }}` → "1 235 €". Always with the currency.
 */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly i18n = inject(I18n);

  transform(cents: number, style: 'eur' | 'signed' | 'round' = 'eur'): string {
    return formatCents(cents, this.i18n.locale(), {
      currency: true,
      sign: style === 'signed',
      round: style === 'round',
    });
  }
}
