/** A declared payment of a member's share into the shared account ("Part versée"). */
export interface SharePayment {
  id: string;
  userId: string;
  /** Cents; negative when an overpayment was given back or left in the treasury. */
  amount: number;
  /** "2027-01-02". */
  paidOn: string;
  createdBy: string | null;
  /** The deposit holding an overpayment left in the treasury. */
  moveId: string | null;
}

/**
 * Where a share stands:
 * - due: nothing paid yet;
 * - partial: paid less than the share (it rose after a payment);
 * - paid: the payments add up to the share;
 * - over: paid more than the share (it fell after a payment).
 */
export type ShareState = 'due' | 'partial' | 'paid' | 'over';

export interface ShareStatus {
  state: ShareState;
  /** Cents paid, all payments summed. */
  paid: number;
  /** Cents left to pay, 0 unless due or partial. */
  rest: number;
  /** Cents paid too much, 0 unless over. */
  over: number;
  /** The member's payments, oldest first. */
  payments: SharePayment[];
}

/** The status of a member's share (cents) given the month's share payments. */
export function shareStatus(share: number, userId: string, payments: SharePayment[]): ShareStatus {
  const own = payments
    .filter((p) => p.userId === userId)
    .sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.id.localeCompare(b.id));
  const paid = own.reduce((sum, p) => sum + p.amount, 0);
  const base = { paid, payments: own, rest: 0, over: 0 };
  if (paid > share) {
    return { ...base, state: 'over', over: paid - share };
  }
  if (paid === share) {
    return { ...base, state: 'paid' };
  }
  return { ...base, state: paid <= 0 ? 'due' : 'partial', rest: share - paid };
}
