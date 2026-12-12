import { z } from 'zod';
import { ERROR_CODES } from './error-codes.js';

/** Body of EVERY error response from the API. */
export const errorResponseSchema = z
  .object({
    statusCode: z.number().int(),
    code: z.enum(ERROR_CODES),
    /** Message in pt-BR, ready to show. */
    message: z.string(),
    /** Only on validation errors: one item per field. */
    details: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional(),
  })
  .meta({ id: 'ApiError' });

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
