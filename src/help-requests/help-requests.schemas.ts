import { z } from 'zod';
import { queryBoolean, uuidSchema } from '../common/http/schemas.js';
import { pageQuerySchema } from '../common/http/pagination.js';

export const listHelpRequestsQuerySchema = pageQuerySchema.extend({
  /** true = só os que ninguém respondeu; false = só os respondidos. */
  open: queryBoolean.optional(),
  occurrenceId: uuidSchema.optional(),
});
export type ListHelpRequestsQuery = z.infer<typeof listHelpRequestsQuerySchema>;
