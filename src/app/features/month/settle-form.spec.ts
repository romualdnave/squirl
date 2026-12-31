import { TestBed } from '@angular/core/testing';
import { LineView, today } from '../../budget/budget';
import { Months } from '../../budget/months';
import { I18n } from '../../core/i18n/i18n';
import { SettleDraft, SettleForm } from './settle-form';

const view = { line: { id: 'line-1' }, budget: 54500, payments: [] } as unknown as LineView;

async function setup(draft: SettleDraft | null = null) {
  const settleLines = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [{ provide: Months, useValue: { settleLines } }],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(SettleForm);
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('monthKey', today().slice(0, 7));
  fixture.componentRef.setInput('draft', draft);
  const several = vi.fn();
  fixture.componentInstance.several.subscribe(several);
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const amount = page.querySelector<HTMLInputElement>('.amount')!;
  const type = (value: string) => {
    amount.value = value;
    amount.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const button = (text: string) =>
    [...page.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;
  const press = async (text: string) => {
    button(text).click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const hint = () => page.querySelector('.hint')!.textContent!.replace(/\s/g, ' ').trim();
  return { settleLines, several, amount, type, button, press, hint };
}

describe('SettleForm', () => {
  it('pays the budget in one touch', async () => {
    const { settleLines, amount, press, hint } = await setup();
    expect(amount.value).toBe('545,00');
    expect(hint()).toContain('C’est le budget prévu');
    await press('Marquer payé');
    expect(settleLines).toHaveBeenCalledWith([{ lineId: 'line-1', amount: 54500 }], today());
  });

  it('pays another amount, or goes back to the budget', async () => {
    const { settleLines, amount, type, press, hint } = await setup();
    type('480');
    expect(hint()).toBe('65,00 € non dépensés, gardés dans le restant du mois.');
    await press('Marquer payé');
    expect(settleLines.mock.calls[0][0][0].amount).toBe(48000);
    type('600');
    expect(hint()).toBe('55,00 € de plus que prévu.');
    await press('Remettre');
    expect(amount.value).toBe('545,00');
  });

  it('refuses what is not an amount, and takes 0 for nothing spent', async () => {
    const { settleLines, type, button, press, hint } = await setup();
    type('abc');
    expect(hint()).toBe('Montant invalide.');
    expect(button('Marquer payé').disabled).toBe(true);
    type('0');
    await press('sans dépense');
    expect(settleLines).toHaveBeenCalledWith([{ lineId: 'line-1', amount: 0 }], today());
  });

  it('hands over what was typed, and starts again from it', async () => {
    const draft = { amount: '480', paidOn: '2026-01-13' };
    const { several, amount, press } = await setup(draft);
    expect(amount.value).toBe('480');
    await press('plusieurs paiements');
    expect(several).toHaveBeenCalledWith(draft);
  });
});
