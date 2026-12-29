import { isMonthKey } from '../../budget/month-key';

export type Screen =
  | { name: 'home' | 'months' | 'treasury' | 'history' | 'categories' }
  | { name: 'month' | 'split'; key: string };

/** The screen an address leads to, when it has placeholders to open on. */
export function screenOf(url: string): Screen | null {
  const [name = '', key = '', split] = url.split(/[?#]/)[0].split('/').slice(1);
  switch (name) {
    case '':
    case 'home':
      return { name: 'home' };
    case 'treasury':
      return { name: key === 'history' ? 'history' : name };
    case 'months':
    case 'categories':
      return { name };
    case 'month':
      return isMonthKey(key) ? { name: split === 'split' ? 'split' : 'month', key } : null;
  }
  return null;
}
