import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, Validators } from '@angular/forms';
import { I18n } from '../core/i18n/i18n';
import { FieldError } from './field-error';

@Component({
  imports: [FieldError],
  template: `<sq-field-error [control]="control" [submitted]="true" />`,
})
class Host {
  readonly control = new FormControl('', { validators: Validators.required });
}

describe('FieldError', () => {
  it('follows the control, even when the form was submitted long ago', async () => {
    TestBed.configureTestingModule({ imports: [Host] });
    TestBed.inject(I18n).use('fr');
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.textContent).toContain('Champ obligatoire.');

    fixture.componentInstance.control.setValue('fixed');
    await fixture.whenStable();
    expect(page.textContent).not.toContain('Champ obligatoire.');

    fixture.componentInstance.control.setValue('');
    await fixture.whenStable();
    expect(page.textContent).toContain('Champ obligatoire.');
  });
});
