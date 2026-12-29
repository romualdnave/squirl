import { TestBed } from '@angular/core/testing';
import { LineView, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { Households } from '../../core/households';
import { I18n } from '../../core/i18n/i18n';
import { Payments } from './payments';

const view = { line: { id: 'line-1' }, payments: [], children: [] } as unknown as LineView;

function setup() {
  const addPayments = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: Months, useValue: { addPayments } },
      { provide: Households, useValue: { current: () => null } },
    ],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(Payments);
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('monthKey', today().slice(0, 7));
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const field = (selector: string) => page.querySelector<HTMLInputElement>(selector)!;
  const fill = (selector: string, value: string) => {
    field(selector).value = value;
    field(selector).dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const add = async () => {
    field('form').dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { addPayments, page, field, fill, add };
}

describe('Payments, quick entry', () => {
  it('dates an expense today unless said otherwise', async () => {
    const { addPayments, field, fill, add } = setup();
    expect(field('input[type=date]').value).toBe(today());
    fill('.amount', '5,13');
    await add();
    expect(addPayments).toHaveBeenCalledWith([
      { lineId: 'line-1', amount: 513, label: '', paidOn: today() },
    ]);
  });

  it('keeps the date that was picked, then goes back to today', async () => {
    const { addPayments, page, field, fill, add } = setup();
    fill('.amount', '5,13');
    fill('input[type=date]', '2026-01-13');
    expect(page.querySelector('[data-testid=payment-date]')!.textContent).toBe('13 janv.');
    expect(page.querySelector('.notice')!.textContent).toContain('le mois du budget');
    await add();
    expect(addPayments.mock.calls[0][0][0].paidOn).toBe('2026-01-13');
    expect(field('input[type=date]').value).toBe(today());
  });

  it('takes a cleared date for today, and sends a refund as a negative amount', async () => {
    const { addPayments, page, fill, add } = setup();
    page.querySelectorAll<HTMLButtonElement>('.toggle button')[1].click();
    fill('.amount', '10,50');
    fill('input[type=date]', '');
    await add();
    expect(addPayments.mock.calls[0][0][0]).toMatchObject({ amount: -1050, paidOn: today() });
  });
});
