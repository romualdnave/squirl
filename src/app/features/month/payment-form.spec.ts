import { TestBed } from '@angular/core/testing';
import { Payment, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { I18n } from '../../core/i18n/i18n';
import { PaymentForm } from './payment-form';

const expense: Payment = {
  id: 'p-1',
  lineId: 'line-1',
  amount: 513,
  paidOn: '2026-12-29',
  label: 'Boulangerie',
  createdBy: null,
};

function setup(payment: Payment | null, updatePayment = vi.fn().mockResolvedValue(undefined)) {
  const addPayments = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: Months, useValue: { updatePayment, addPayments } }],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(PaymentForm);
  fixture.componentRef.setInput('lineId', 'line-1');
  fixture.componentRef.setInput('payment', payment);
  fixture.componentRef.setInput('monthKey', '2026-12');
  const changed = vi.fn();
  fixture.componentInstance.changed.subscribe(changed);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const field = (id: string) => page.querySelector<HTMLInputElement>(`#payment-${id}`)!;
  const fill = (id: string, value: string) => {
    field(id).value = value;
    field(id).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const save = async () => {
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { updatePayment, addPayments, changed, page, field, fill, save };
}

describe('PaymentForm', () => {
  it('starts from the payment and saves its new date', async () => {
    const { updatePayment, changed, field, fill, save } = setup(expense);
    expect(field('label').value).toBe('Boulangerie');
    expect(field('amount').value).toBe('5,13');
    expect(field('date').value).toBe('2026-12-29');
    fill('date', '2026-12-13');
    await save();
    expect(updatePayment).toHaveBeenCalledWith('p-1', {
      amount: 513,
      label: 'Boulangerie',
      paidOn: '2026-12-13',
    });
    expect(changed).toHaveBeenCalledOnce();
  });

  it('keeps the sign of a refund, and turns it into an expense on demand', async () => {
    const { updatePayment, page, field, save } = setup({ ...expense, amount: -1050 });
    expect(field('amount').value).toBe('10,50');
    await save();
    expect(updatePayment.mock.calls[0][1].amount).toBe(-1050);
    page.querySelector<HTMLButtonElement>('sq-payment-kind button')!.click();
    await save();
    expect(updatePayment.mock.calls[1][1].amount).toBe(1050);
  });

  it('accepts a date outside the month, with a reminder', async () => {
    const { updatePayment, page, fill, save } = setup(expense);
    expect(page.querySelector('.notice')).toBeNull();
    fill('date', '2027-01-02');
    expect(page.querySelector('.notice')!.textContent).toContain('décembre 2026');
    await save();
    expect(updatePayment.mock.calls[0][1].paidOn).toBe('2027-01-02');
  });

  it('refuses a wrong amount or no date', async () => {
    const { updatePayment, fill, save } = setup(expense);
    fill('amount', 'abc');
    await save();
    fill('amount', '5');
    fill('date', '');
    await save();
    expect(updatePayment).not.toHaveBeenCalled();
  });

  it('adds a payment when there is none to correct', async () => {
    const { updatePayment, addPayments, changed, page, field, fill, save } = setup(null);
    expect(field('amount').value).toBe('');
    expect(field('date').value).toBe(today());
    page.querySelectorAll<HTMLButtonElement>('sq-payment-kind button')[1].click();
    fill('label', 'Avance rendue');
    fill('amount', '40');
    await save();
    expect(addPayments).toHaveBeenCalledWith([
      { lineId: 'line-1', amount: -4000, label: 'Avance rendue', paidOn: today() },
    ]);
    expect(updatePayment).not.toHaveBeenCalled();
    expect(changed).toHaveBeenCalledOnce();
  });

  it('says so when the payment could not be saved', async () => {
    const { changed, page, save } = setup(expense, vi.fn().mockRejectedValue(new Error('locked')));
    await save();
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });
});
