import { STATUS_CODES } from 'node:http';
import { tr, type MessageKey, type MessageParams } from '../i18n/index.js';

export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string;
}

/** An error whose message is a catalog key (translated per request language by the error handler). */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly key: MessageKey,
    public readonly params: MessageParams = {},
  ) {
    super(tr('en', key, params));
    this.name = 'AppError';
  }
}

export const badRequest = (key: MessageKey, params?: MessageParams) => new AppError(400, key, params);
export const unauthorized = (key: MessageKey = 'unauthorized') => new AppError(401, key);
export const forbidden = (key: MessageKey = 'forbidden', params?: MessageParams) =>
  new AppError(403, key, params);
export const notFound = (key: MessageKey = 'notFound') => new AppError(404, key);

export function errorBody(statusCode: number, message: string): ErrorBody {
  return { statusCode, error: STATUS_CODES[statusCode] ?? 'Error', message };
}

/** Shape shared by PostgREST, Storage and Auth errors from supabase-js. */
export interface SupabaseLikeError {
  code?: string | null;
  message?: string | null;
  status?: number | null;
  statusCode?: string | number | null;
}

/**
 * Converts a Supabase/Postgres error into an AppError without leaking internals.
 * Custom SQLSTATEs CS001-CS007 come from the SQL functions (migration 0004).
 */
export function fromSupabase(err: SupabaseLikeError): AppError {
  const code = err.code ?? '';
  switch (code) {
    case 'CS001':
      return new AppError(404, 'scanRoomNotFound');
    case 'CS002':
      return new AppError(403, 'scanNotAssigned');
    case 'CS003':
      return new AppError(422, /future/i.test(err.message ?? '') ? 'scanInFuture' : 'scanTooOld');
    case 'CS004':
      return new AppError(409, 'scanIdUsed');
    case 'CS005':
      return new AppError(404, 'scanNotFound');
    case 'CS006':
      return new AppError(401, 'scanNotAuthenticated');
    case 'CS007':
      return new AppError(400, 'scanInvalidPayload');
    case 'CS008':
      return new AppError(422, 'scanOutsideSchedule');
    case 'CS009':
      return new AppError(409, 'photoAlreadyAttached');
    case '42501':
      return forbidden();
    case 'PGRST116': // single() matched 0 rows
      return notFound();
    case '23505':
      return new AppError(409, 'conflictExists');
    case '23503':
      return badRequest('referenceViolation');
    case '23514':
      return badRequest('checkViolation');
    case '22P02':
    case '22007':
    case '22008':
      return badRequest('invalidValueFormat');
    case 'PGRST301':
    case 'PGRST303':
      return unauthorized('invalidToken');
    default:
      break;
  }

  const status = typeof err.status === 'number' ? err.status : Number(err.statusCode);
  if (status === 404) return notFound();
  if (status === 401) return unauthorized();
  if (status === 403) return forbidden();
  return new AppError(500, 'internal');
}
