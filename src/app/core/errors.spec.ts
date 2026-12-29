import { errorMessage } from './errors';

describe('errorMessage', () => {
  it('reads the hint of database functions', () => {
    expect(errorMessage({ code: 'P0001', hint: 'already_member' })).toBe('error.alreadyMember');
    expect(errorMessage({ code: 'P0001', hint: 'household_full' })).toBe('error.householdFull');
    expect(errorMessage({ code: 'P0001', hint: 'invalid_invite' })).toBe('invite.invalid');
    expect(errorMessage({ code: 'P0001', hint: 'too_many_tests' })).toBe('error.rateLimit');
  });

  it('reads the code of Auth errors', () => {
    expect(errorMessage({ code: 'invalid_credentials' })).toBe('error.invalidCredentials');
    expect(errorMessage({ code: 'email_not_confirmed' })).toBe('error.emailNotConfirmed');
    expect(errorMessage({ code: 'user_already_exists' })).toBe('error.userExists');
    expect(errorMessage({ code: 'otp_expired' })).toBe('error.badCode');
    expect(errorMessage({ code: 'weak_password' })).toBe('error.weakPassword');
    expect(errorMessage({ code: 'over_email_send_rate_limit' })).toBe('error.rateLimit');
    expect(errorMessage({ code: 'wrong_current' })).toBe('error.wrongCurrent');
    expect(errorMessage({ code: 'same_password' })).toBe('error.samePassword');
    expect(errorMessage({ code: 'email_address_invalid' })).toBe('error.email');
  });

  it('recognises network failures', () => {
    expect(errorMessage(new TypeError('Failed to fetch'))).toBe('error.network');
    expect(errorMessage({ name: 'AuthRetryableFetchError', message: '' })).toBe('error.network');
  });

  it('falls back to a generic message', () => {
    expect(errorMessage(null)).toBe('error.generic');
    expect(errorMessage({ code: 'unexpected_failure' })).toBe('error.generic');
  });
});
