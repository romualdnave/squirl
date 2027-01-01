import { DOCUMENT, Injectable, inject } from '@angular/core';

/** Where the shapes are kept on the device. */
export const shapesKey = 'squirl.shapes';

/** What each screen assumes before it was ever opened on this device. */
export const defaultShapes = {
  home: {
    /** The reminder that the household has a single member. */
    reminder: false,
    /** The card offering notifications. */
    push: false,
    month: true,
    /** How many pills under the month: settled, to pay, over budget. */
    pills: 2,
    /** The next month under the current one, prepared or to prepare. */
    next: false,
    /** The button that prepares the current month. */
    prepare: false,
    lastCarry: true,
    nextCarry: true,
  },
  /** The number of lines in each category, and whether the split asks for something. */
  month: { groups: [3, 2, 3], ask: false },
  split: { members: 2 },
  treasury: { catchUp: false, pending: false, entries: 4 },
  /** The number of treasury entries in each year. */
  history: { years: [4] },
  /** The number of months in each year. */
  months: { years: [4] },
  categories: { count: 6 },
};

export type Shapes = typeof defaultShapes;

/** The longest list worth reserving room for: more would be below the fold. */
const longest = 12;

function sameKind(value: unknown, sample: unknown): boolean {
  if (Array.isArray(sample)) {
    return Array.isArray(value) && value.every((v) => sameKind(v, 0));
  }
  return typeof sample === 'number'
    ? Number.isInteger(value) && (value as number) >= 0
    : typeof value === typeof sample;
}

/**
 * How each screen looked when last opened on this device, so that its
 * placeholders reserve the right room and nothing moves once it is loaded.
 * Only counts and yes/no: never the household's data.
 */
@Injectable({ providedIn: 'root' })
export class ScreenShapes {
  private readonly storage = inject(DOCUMENT).defaultView?.localStorage;

  get<K extends keyof Shapes>(screen: K): Shapes[K] {
    const shape: Record<string, unknown> = { ...defaultShapes[screen] };
    const stored = this.read()[screen];
    if (stored && typeof stored === 'object') {
      for (const [name, value] of Object.entries(stored)) {
        if (name in shape && sameKind(value, shape[name])) {
          shape[name] = value;
        }
      }
    }
    return shape as Shapes[K];
  }

  set<K extends keyof Shapes>(screen: K, shape: Shapes[K]): void {
    try {
      this.storage?.setItem(shapesKey, JSON.stringify({ ...this.read(), [screen]: shape }));
    } catch {
      // Private browsing may refuse storage: the default shapes do.
    }
  }

  private read(): Partial<Record<keyof Shapes, unknown>> {
    try {
      const value: unknown = JSON.parse(this.storage?.getItem(shapesKey) ?? 'null');
      return value && typeof value === 'object' ? value : {};
    } catch {
      return {};
    }
  }
}

/** The indexes to repeat a placeholder over: at most what fits on a screen. */
export function times(count: number): number[] {
  return Array.from({ length: Math.min(count, longest) }, (_, i) => i);
}

/** Cuts the lists of a grouped screen once they fill it, dropping empty ones. */
export function fitting(counts: readonly number[]): number[] {
  const kept: number[] = [];
  let room = longest;
  for (const count of counts) {
    if (room <= 0) {
      break;
    }
    if (count > 0) {
      kept.push(Math.min(count, room));
      room -= count;
    }
  }
  return kept;
}
