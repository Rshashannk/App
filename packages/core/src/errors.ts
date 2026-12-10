/** Errors the app can act on. Anything else is `unknown` and shown as a generic failure. */
export type AppErrorKind =
  | 'network' // no response: keep queued work and retry
  | 'not_authenticated'
  | 'not_allowed'
  | 'sign_in_required'
  | 'consent_required'
  | 'too_many_attempts'
  | 'already_member'
  | 'invalid_input'
  | 'not_found'
  | 'limit_reached'
  | 'unknown';

export class AppError extends Error {
  readonly kind: AppErrorKind;
  constructor(kind: AppErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'AppError';
    this.kind = kind;
  }
  get retryable(): boolean {
    return this.kind === 'network';
  }
}

interface PostgrestLikeError {
  code?: string | undefined;
  message?: string | undefined;
}

/** Maps a supabase-js / PostgREST error (SQLSTATE in `code`) to an AppError. */
export function toAppError(error: PostgrestLikeError | null | undefined): AppError {
  const code = error?.code ?? '';
  const message = error?.message ?? '';
  if (code === 'PT429') return new AppError('too_many_attempts', message);
  if (code === '42501') {
    if (message.includes('sign_in_required')) return new AppError('sign_in_required', message);
    if (message.includes('consent_required')) return new AppError('consent_required', message);
    if (message.includes('not_authenticated')) return new AppError('not_authenticated', message);
    return new AppError('not_allowed', message);
  }
  if (code === '23505' && message.includes('already_member'))
    return new AppError('already_member', message);
  if (code === 'P0002') return new AppError('not_found', message);
  if (code === '54000') return new AppError('limit_reached', message);
  if (/^(22|23)/.test(code)) return new AppError('invalid_input', message);
  // No SQLSTATE and no HTTP response: the request never reached the server.
  if (code === '' && /fetch|network|timed? ?out|abort/i.test(message))
    return new AppError('network', message);
  return new AppError('unknown', message);
}
