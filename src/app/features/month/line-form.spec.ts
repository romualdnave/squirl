import { TestBed } from '@angular/core/testing';
import { I18n } from '../../core/i18n/i18n';
import { Months } from '../../budget/months';
import { LineForm } from './line-form';

function setup() {
  TestBed.configureTestingModule({
    imports: [LineForm],
    providers: [{ provide: Months, useValue: {} }],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(LineForm);
  fixture.componentRef.setInput('monthId', 'm1');
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const kind = page.querySelector<HTMLSelectElement>('#line-kind')!;
  const hint = () => page.querySelector('#line-kind-hint')!.textContent!.trim();
  return { fixture, kind, hint };
}

describe('LineForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists plain names where the browser shows its own list', () => {
    vi.stubGlobal('CSS', { supports: () => false });
    const { fixture, kind, hint } = setup();
    expect(kind.querySelector('button')).toBeNull();
    expect(Array.from(kind.options).map((o) => o.textContent!.trim())).toEqual([
      'Charge',
      'Enveloppe',
      'Épargne',
      'Cagnotte',
    ]);
    expect(hint()).toBe('Un paiement attendu dans le mois');

    kind.value = kind.options[1].value;
    kind.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(hint()).toBe('Plusieurs dépenses à ne pas dépasser');
  });

  it('explains each kind where the app styles the list', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const { kind } = setup();
    expect(kind.querySelector('button')!.textContent!.trim()).toBe('Charge');
    expect(kind.options[3].textContent).toContain('Provision pour une dépense annuelle');
  });
});
