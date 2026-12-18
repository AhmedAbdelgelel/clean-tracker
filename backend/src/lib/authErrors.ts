import { AppError } from './errors.js';

interface AuthLikeError {
  code?: string | undefined;
  status?: number | undefined;
  message?: string;
}

/** Maps Supabase Auth errors to API errors without leaking internals. */
export function fromAuthError(err: AuthLikeError): AppError {
  switch (err.code) {
    case 'user_already_exists':
    case 'email_exists':
      return new AppError(409, 'accountExists');
    case 'weak_password':
      return new AppError(400, 'weakPassword');
    case 'validation_failed':
    case 'email_address_invalid':
      return new AppError(400, 'invalidCredentialsFormat');
    case 'invalid_credentials':
      return new AppError(401, 'invalidCredentials');
    case 'email_not_confirmed':
      return new AppError(403, 'emailNotConfirmed');
    case 'over_request_rate_limit':
    case 'over_email_send_rate_limit':
      return new AppError(429, 'tooManyRequests');
    case 'signup_disabled':
      return new AppError(403, 'signupDisabled');
    default:
      break;
  }
  if (err.status === 400 || err.status === 401 || err.status === 422) {
    return new AppError(err.status === 422 ? 400 : err.status, 'authRejected');
  }
  if (err.status === 429) return new AppError(429, 'tooManyRequests');
  return new AppError(500, 'internal');
}
