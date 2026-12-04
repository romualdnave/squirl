import { SharePayment, shareStatus } from './shares';

function payment(id: string, userId: string, amount: number, paidOn: string): SharePayment {
  return { id, userId, amount, paidOn, createdBy: userId, moveId: null };
}

describe('shareStatus', () => {
  const sixtine = 'sixtine';
  const romuald = 'romuald';

  it('is due while nothing is paid', () => {
    expect(shareStatus(97200, sixtine, [payment('1', romuald, 118800, '2027-01-02')])).toEqual({
      state: 'due',
      paid: 0,
      rest: 97200,
      over: 0,
      payments: [],
    });
  });

  it('is paid when the payments reach the share', () => {
    const status = shareStatus(97200, sixtine, [payment('1', sixtine, 97200, '2027-01-02')]);
    expect(status.state).toBe('paid');
    expect(status.rest).toBe(0);
  });

  it('shows the rest when the share rose after a payment', () => {
    const status = shareStatus(99450, sixtine, [payment('1', sixtine, 97200, '2027-01-02')]);
    expect(status).toEqual(expect.objectContaining({ state: 'partial', paid: 97200, rest: 2250 }));
  });

  it('shows the overpayment when the share fell after a payment', () => {
    const status = shareStatus(95850, sixtine, [payment('1', sixtine, 97200, '2027-01-02')]);
    expect(status).toEqual(expect.objectContaining({ state: 'over', over: 1350, rest: 0 }));
  });

  it('is settled by a negative payment, and lists payments oldest first', () => {
    const status = shareStatus(95850, sixtine, [
      payment('2', sixtine, -1350, '2027-01-09'),
      payment('1', sixtine, 97200, '2027-01-02'),
    ]);
    expect(status.state).toBe('paid');
    expect(status.payments.map((p) => p.id)).toEqual(['1', '2']);
  });
});
