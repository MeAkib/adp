import { type PipeTransform } from '@nestjs/common';

import { apiError } from './api-error';

import type { z } from 'zod';

/** Validates a request body with a Zod schema from @adp/diagram-model. Like an Angular validator, but on the server. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const issue = result.error.issues[0];
    const where = issue.path.length ? `${issue.path.join('.')}: ` : '';
    throw apiError('invalid_request', `${where}${issue.message}`);
  }
}
