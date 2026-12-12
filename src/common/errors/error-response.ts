import { z } from 'zod';
import { ERROR_CODES } from './error-codes.js';

/** Corpo de TODA resposta de erro da API. */
export const errorResponseSchema = z
  .object({
    statusCode: z.number().int(),
    code: z.enum(ERROR_CODES),
    /** Mensagem em pt-BR, pronta para mostrar. */
    message: z.string(),
    /** Só em erros de validação: um item por campo. */
    details: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional(),
  })
  .meta({ id: 'ApiError' });

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
