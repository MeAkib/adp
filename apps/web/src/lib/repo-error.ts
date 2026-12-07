import type { ApiErrorCode } from '@adp/diagram-model';

/** What went wrong, with a message the user can read. `network` = the server could not be reached. */
export class RepoError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'network' | 'server',
    message: string,
  ) {
    super(message);
    this.name = 'RepoError';
  }
}

export const errorMessage = (e: unknown) =>
  e instanceof RepoError ? e.message : 'Something went wrong. Try again, or reload the page.';
