import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { formatCents, parseAmount } from '../core/money';

/**
 * An amount field: a number or a small calculation, positive unless allowed
 * otherwise, read in the interface's locale.
 */
export function amountValidator(
  options: { required?: boolean; min?: number; locale?: () => string } = {},
): ValidatorFn {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const text = (control.value ?? '').trim();
    if (!text) {
      return options.required ? { required: true } : null;
    }
    const cents = parseAmount(text, options.locale?.());
    if (cents === null || (options.min !== undefined && cents < options.min)) {
      return { amount: true };
    }
    return null;
  };
}

/** Cents as an amount field shows them: "1050,00" (no thousands separator, easy to edit). */
export function amountText(cents: number, locale: string): string {
  return formatCents(cents, locale).replace(/[\s  ,](?=\d{3}(\D|$))/g, '');
}
