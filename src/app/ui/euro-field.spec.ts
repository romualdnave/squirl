import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n';
import { EuroField } from './euro-field';

@Component({
  imports: [EuroField],
  template: `<sq-euro-field><input value="5,13" /></sq-euro-field>`,
})
class Host {}

describe('EuroField', () => {
  it('shows the euro sign after the amount in French, before it in English', () => {
    TestBed.inject(I18n).use('fr');
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const field = (fixture.nativeElement as HTMLElement).querySelector('sq-euro-field')!;
    expect(field.textContent).toBe('€');
    expect(field.querySelector('input')!.value).toBe('5,13');
    expect(field.classList).not.toContain('before');

    TestBed.inject(I18n).use('en');
    fixture.detectChanges();
    expect(field.classList).toContain('before');
  });
});
