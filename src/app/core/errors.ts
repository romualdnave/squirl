import { MessageKey } from './i18n/messages';

/**
 * Turns an error from Supabase (Auth or a database function) into a message
 * of the dictionary. Database functions tag the errors the interface explains
 * with a hint; Auth errors carry a code.
 */
export function errorMessage(error: unknown): MessageKey {
  const e = (error ?? {}) as { code?: unknown; hint?: unknown; message?: unknown; name?: unknown };
  const code = typeof e.code === 'string' ? e.code : '';
  const hint = typeof e.hint === 'string' ? e.hint : '';
  const message = typeof e.message === 'string' ? e.message : '';

  switch (hint) {
    case 'already_member':
      return 'error.alreadyMember';
    case 'household_full':
      return 'error.householdFull';
    case 'invalid_invite':
      return 'invite.invalid';
    case 'already_requested':
      return 'error.alreadyRequested';
    case 'cannot_request':
      return 'error.cannotRequest';
    case 'too_many_tests':
      return 'error.rateLimit';
  }
  if (code === '23505' && message.includes('categories_name_unique')) {
    return 'error.categoryExists';
  }
  switch (code) {
    case 'invalid_credentials':
      return 'error.invalidCredentials';
    case 'email_not_confirmed':
      return 'error.emailNotConfirmed';
    case 'user_already_exists':
    case 'email_exists':
      return 'error.userExists';
    case 'otp_expired':
      return 'error.badCode';
    case 'weak_password':
      return 'error.weakPassword';
    case 'wrong_current':
      return 'error.wrongCurrent';
    case 'same_password':
      return 'error.samePassword';
    case 'email_address_invalid':
      return 'error.email';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'error.rateLimit';
  }
  if (e.name === 'AuthRetryableFetchError' || /failed to fetch|network/i.test(message)) {
    return 'error.network';
  }
  return 'error.generic';
}
