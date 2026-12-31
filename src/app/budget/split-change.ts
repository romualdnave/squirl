import { SharePayment, ShareStatus, shareStatus } from './shares';
import { SplitMember, SplitMode, SplitPart, split } from './split';

/** What decides the shares of a month. */
export interface SplitSettings {
  budget: number;
  mode: SplitMode;
  members: SplitMember[];
}

/** An edit of the split: another mode, a member's income or a manual percentage. */
export interface SplitEdit {
  mode?: SplitMode;
  /** Cents, or null when the income is cleared. */
  income?: { userId: string; income: number | null };
  /** The percentage of one member; the others get the rest, so theirs is cleared. */
  manual?: { userId: string; share: number | null };
}

/** A member's share after an edit, next to what it was. */
export interface ShareChange extends SplitPart {
  /** Cents before the edit, or null when the share stays the same. */
  was: number | null;
  /** Where the changed share would stand, when some of it is already paid. */
  status: ShareStatus | null;
}

export function applyEdit(settings: SplitSettings, edit: SplitEdit): SplitSettings {
  const { income, manual } = edit;
  return {
    ...settings,
    mode: edit.mode ?? settings.mode,
    members: settings.members.map((member) => ({
      ...member,
      income: income?.userId === member.userId ? income.income : member.income,
      manualShare: !manual
        ? member.manualShare
        : manual.userId === member.userId
          ? manual.share
          : null,
    })),
  };
}

/** What an edit does to each share, or null when either split is incomplete. */
export function shareChanges(
  settings: SplitSettings,
  edit: SplitEdit,
  payments: SharePayment[],
): ShareChange[] | null {
  const partsOf = (s: SplitSettings) => split(s.budget, s.mode, s.members);
  const before = partsOf(settings);
  const after = partsOf(applyEdit(settings, edit));
  if (!before || !after) {
    return null;
  }
  return after.map((part, i) => {
    const moved = part.share !== before[i].share;
    const status = shareStatus(part.share, part.userId, payments);
    return {
      ...part,
      was: moved ? before[i].share : null,
      status: moved && status.paid > 0 ? status : null,
    };
  });
}

/**
 * Whether an edit is shown before it applies: once a share is paid, when it
 * moves the shares, or when it opens the manual mode, whose percentage is
 * then chosen with its effect in sight.
 */
export function needsConfirm(
  settings: SplitSettings,
  edit: SplitEdit,
  payments: SharePayment[],
): boolean {
  const changes = shareChanges(settings, edit, payments);
  const paid = settings.members.some(
    (m) => payments.reduce((sum, p) => sum + (p.userId === m.userId ? p.amount : 0), 0) > 0,
  );
  return !!changes && paid && (edit.mode === 'manual' || changes.some((c) => c.was !== null));
}

/** The percentage (0 to 100, two decimals) the manual mode starts from: the current one, else half. */
export function manualStart(settings: SplitSettings): number {
  const parts = split(settings.budget, settings.mode, settings.members);
  const coefficient = parts?.[0].coefficient ?? 1 / Math.min(2, settings.members.length || 1);
  return Math.round(coefficient * 10_000) / 100;
}

/** A percentage typed by the user: null when empty, undefined when not between 0 and 100. */
export function parsePercent(text: string): number | null | undefined {
  const trimmed = text.trim().replace(',', '.').replace('%', '').trim();
  if (!trimmed) {
    return null;
  }
  const share = Number(trimmed);
  return Number.isFinite(share) && share >= 0 && share <= 100
    ? Math.round(share * 100) / 100
    : undefined;
}
