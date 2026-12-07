import { HttpException } from '@nestjs/common';

import type { ApiError, ApiErrorCode } from '@adp/diagram-model';

const STATUS: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  invalid_doc: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  locked: 409,
  pending_change: 409,
  not_lock_holder: 409,
  no_changes: 409,
  conflict: 409,
  too_many_attempts: 429,
};

/**
 * Throw a 4xx with a stable `code` (for the client) and a plain-English `message` (for the user).
 * Nest sends the object as the JSON body.
 */
export function apiError(code: ApiErrorCode, message: string): HttpException {
  const statusCode = STATUS[code];
  const body: ApiError = { statusCode, code, message };
  return new HttpException(body, statusCode);
}

/** Postgres error code of a failed query (Drizzle wraps the driver error in `cause`). */
export function pgCode(e: unknown): string | undefined {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.cause?.code ?? err?.code;
}
