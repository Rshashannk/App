import { AppError } from '@family-checkin/core';
import { t } from '../strings';

export function errorMessage(e: unknown): string {
  if (e instanceof AppError) {
    if (e.kind === 'network') return t.networkError;
    if (e.kind === 'too_many_attempts') return t.locked;
    if (e.kind === 'limit_reached') return t.limitReached;
  }
  return t.genericError;
}
