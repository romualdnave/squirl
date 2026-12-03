/**
 * An invitation code met before the account exists. It is kept on the device
 * and in the account's metadata, so that the account joins the household as
 * soon as it is confirmed, even on another device or after the app was closed.
 */
const KEY = 'squirl.invite';

/** Extracts a code from what the user pasted: the code itself or an invitation link. */
export function readInviteCode(input: string): string | null {
  const match = /([a-z]+-[a-z]+-\d{3})\s*$/i.exec(input.trim());
  return match ? match[1].toLowerCase() : null;
}

export const pendingInvite = {
  get(): string | null {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set(code: string): void {
    try {
      localStorage.setItem(KEY, code);
    } catch {
      // Private browsing: the account metadata still holds the code.
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing to clear.
    }
  },
};
