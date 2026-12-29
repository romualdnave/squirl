/**
 * An invitation code met before the account exists. It is kept on the device
 * and in the account's metadata, so that the account is offered the invitation
 * as soon as it is confirmed, even on another device or after the app was closed.
 */
const KEY = 'squirl.invite';

/**
 * Extracts a code from what the user pasted: the code itself or an invitation
 * link. Codes are five words and four digits
 * ("acorn-maple-fern-oak-ivy-4172"); the shorter ones sent before
 * ("acorn-maple-fern-4172") still work until they expire.
 */
export function readInviteCode(input: string): string | null {
  const match = /(?:^|[/\s])([a-z]+(?:-[a-z]+){2}(?:(?:-[a-z]+){2})?-\d{4})\s*$/i.exec(
    input.trim(),
  );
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
