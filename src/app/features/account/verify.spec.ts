import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { accountDraft } from '../../core/account-draft';
import { Auth } from '../../core/auth';
import { I18n } from '../../core/i18n/i18n';
import { Onboarding } from '../../core/onboarding';
import { Verify } from './verify';

describe('Verify', () => {
  afterEach(() => accountDraft.clear());

  async function setUp(auth: Partial<Record<keyof Auth, unknown>>) {
    TestBed.configureTestingModule({
      imports: [Verify],
      providers: [
        provideRouter([]),
        { provide: Auth, useValue: auth },
        { provide: Onboarding, useValue: { afterSignIn: vi.fn() } },
      ],
    });
    TestBed.inject(I18n).use('fr');
    const fixture = TestBed.createComponent(Verify);
    fixture.componentRef.setInput('email', 'lou@example.test');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const type = async (code: string) => {
      const input = page.querySelector<HTMLInputElement>('#code')!;
      input.value = code;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const text = () => page.textContent ?? '';
    return { fixture, page, type, text };
  }

  it('shows the address in bold and checks the code at its sixth digit', async () => {
    const auth = { verifySignUp: vi.fn().mockResolvedValue(undefined) };
    const { page, type } = await setUp(auth);
    expect(page.querySelector('strong')?.textContent).toBe('lou@example.test');

    await type('12345');
    expect(auth.verifySignUp).not.toHaveBeenCalled();
    await type('123456');
    expect(auth.verifySignUp).toHaveBeenCalledExactlyOnceWith('lou@example.test', '123456');
  });

  it('keeps one message at a time', async () => {
    const auth = {
      verifySignUp: vi.fn().mockRejectedValue({ code: 'otp_expired', message: 'expired' }),
      resendSignUp: vi.fn().mockResolvedValue(undefined),
    };
    const { fixture, page, type, text } = await setUp(auth);

    await type('000000');
    expect(text()).toContain('Code incorrect ou expiré.');

    (page.querySelectorAll('button')[1] as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(text()).toContain('Un nouveau code vient de partir.');
    expect(text()).not.toContain('Code incorrect ou expiré.');

    await type('000001');
    expect(text()).toContain('Code incorrect ou expiré.');
    expect(text()).not.toContain('Un nouveau code vient de partir.');
  });

  it('goes back to the sign-up form, with what was typed', async () => {
    accountDraft.set({ from: 'signup', name: 'Lou', email: 'lou@example.test', password: 'x' });
    const { page } = await setUp({});
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const edit = [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Modifier l’adresse'),
    )!;
    edit.click();
    expect(navigate).toHaveBeenCalledWith(['/signup'], { queryParams: {} });
    expect(accountDraft.take('signup')?.password).toBe('x');
  });
});
