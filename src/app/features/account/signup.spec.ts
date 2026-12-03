import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Auth } from '../../core/auth';
import { I18n } from '../../core/i18n/i18n';
import { SignUp } from './signup';

describe('SignUp', () => {
  it('shows what is missing instead of calling Supabase', async () => {
    const auth = { signUp: vi.fn() };
    TestBed.configureTestingModule({
      imports: [SignUp],
      providers: [provideRouter([]), { provide: Auth, useValue: auth }],
    });
    TestBed.inject(I18n).use('fr');
    const fixture = TestBed.createComponent(SignUp);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;

    page.querySelector<HTMLInputElement>('#email')!.value = 'not-an-email';
    page.querySelector<HTMLInputElement>('#email')!.dispatchEvent(new Event('input'));
    page.querySelector<HTMLInputElement>('#password')!.value = 'short';
    page.querySelector<HTMLInputElement>('#password')!.dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();

    const errors = [...page.querySelectorAll('.field-error')].map((e) => e.textContent?.trim());
    expect(errors).toEqual([
      'Champ obligatoire.',
      'Adresse e-mail invalide.',
      '8 caractères au moins.',
    ]);
    expect(auth.signUp).not.toHaveBeenCalled();
  });
});
