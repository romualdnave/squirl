import { TestBed } from '@angular/core/testing';
import { I18n } from '../../core/i18n/i18n';
import { Months } from '../../budget/months';
import { LineView } from '../../budget/budget';
import { LineEntry, LineForm } from './line-form';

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

/** The form on an existing line, with what it hands over when an item is to be added. */
function edit(view: { parentId?: string; children?: unknown[] } = {}, entry?: LineEntry) {
  TestBed.configureTestingModule({
    imports: [LineForm],
    providers: [{ provide: Months, useValue: {} }],
  });
  TestBed.inject(I18n).use('fr');
  const fixture = TestBed.createComponent(LineForm);
  fixture.componentRef.setInput('monthId', 'm1');
  fixture.componentRef.setInput('line', {
    line: {
      id: 'l1',
      parentId: view.parentId ?? null,
      label: 'Nounou',
      kind: 'charge',
      categoryId: null,
      budget: 38000,
      comment: null,
      recurring: true,
    },
    children: view.children ?? [],
  } as unknown as LineView);
  fixture.componentRef.setInput('entry', entry ?? null);
  const asked: (LineEntry | null)[] = [];
  fixture.componentInstance.addSub.subscribe((e) => asked.push(e));
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  return {
    page,
    asked,
    label: page.querySelector<HTMLInputElement>('#line-label')!,
    add: page.querySelector<HTMLButtonElement>('.add-sub'),
  };
}

describe('LineForm', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers to split a line that has no items yet', () => {
    expect(edit().add!.textContent).toContain('Ajouter un poste');
  });

  it('does not offer it on a line with items, nor on an item', () => {
    expect(edit({ children: [{}] }).add).toBeNull();
    TestBed.resetTestingModule();
    expect(edit({ parentId: 'l0' }).add).toBeNull();
  });

  it('hands over what is typed and not saved, and takes it back', () => {
    const first = edit();
    first.add!.click();
    expect(first.asked).toEqual([null]);

    first.label.value = 'Nounou et avance';
    first.label.dispatchEvent(new Event('input'));
    first.add!.click();
    const entry = first.asked[1]!;
    expect(entry.label).toBe('Nounou et avance');

    TestBed.resetTestingModule();
    const again = edit({}, entry);
    expect(again.label.value).toBe('Nounou et avance');
    again.add!.click();
    expect(again.asked).toEqual([entry]);
  });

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
