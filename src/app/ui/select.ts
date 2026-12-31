/**
 * Whether the browser lets the app style an open `<select>` and show more than
 * a name in its options (Safari 27, Chrome 135). Elsewhere, the browser shows
 * its own list and flattens an option to plain text. See `styles.css`.
 */
export function richSelect(): boolean {
  return typeof CSS !== 'undefined' && !!CSS.supports?.('appearance', 'base-select');
}

/** Whether a list opened by a `<select>` is showing, when the app styles it. */
export function selectOpen(): boolean {
  if (!richSelect()) {
    return false;
  }
  try {
    return !!document.querySelector('select:open');
  } catch {
    // The browser does not know :open.
    return false;
  }
}
