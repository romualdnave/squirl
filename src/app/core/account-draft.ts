/**
 * What was typed on the sign-up or sign-in form before the code screen, kept
 * in memory only (never stored: it holds the password) so that "Modifier
 * l’adresse" brings the form back as it was.
 */
export interface AccountDraft {
  from: 'signup' | 'signin';
  name: string;
  email: string;
  password: string;
}

let draft: AccountDraft | null = null;

export const accountDraft = {
  get(): AccountDraft | null {
    return draft;
  },
  set(value: AccountDraft): void {
    draft = value;
  },
  /** Returns the draft left by `from`, once, and forgets it. */
  take(from: AccountDraft['from']): AccountDraft | null {
    const value = draft?.from === from ? draft : null;
    if (value) {
      draft = null;
    }
    return value;
  },
  clear(): void {
    draft = null;
  },
};
