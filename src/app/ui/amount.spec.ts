import { FormControl } from '@angular/forms';
import { amountText, amountValidator } from './amount';

describe('amountValidator', () => {
  it('accepts amounts and calculations', () => {
    const control = new FormControl('70,99-16', amountValidator({ min: 0 }));
    expect(control.valid).toBe(true);
  });

  it('rejects invalid or negative amounts', () => {
    expect(new FormControl('abc', amountValidator()).errors).toEqual({ amount: true });
    expect(new FormControl('-5', amountValidator({ min: 0 })).errors).toEqual({ amount: true });
  });

  it('treats an empty field as required only on request', () => {
    expect(new FormControl('', amountValidator()).valid).toBe(true);
    expect(new FormControl('', amountValidator({ required: true })).errors).toEqual({
      required: true,
    });
  });
});

describe('amountText', () => {
  it('drops the thousands separator so that the field reads back', () => {
    expect(amountText(105000, 'fr-FR')).toBe('1050,00');
    expect(amountText(105000, 'en-GB')).toBe('1050.00');
    expect(amountText(123456789, 'fr-FR')).toBe('1234567,89');
    expect(amountText(4500, 'fr-FR')).toBe('45,00');
  });
});
