/** Lower case, without accents. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function wordsOf(text: string): string[] {
  return plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Whether a month's name ("Février 2025") answers a search: each word typed
 * starts a word of the name, so "fev", "2025" and "fév 2025" all do.
 */
export function matchesMonth(name: string, search: string): boolean {
  const parts = wordsOf(name);
  return wordsOf(search).every((word) => parts.some((part) => part.startsWith(word)));
}
