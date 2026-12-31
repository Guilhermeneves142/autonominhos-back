import { applyDecorators, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { z } from 'zod';
import { errorResponseSchema } from '../errors/error-response.js';

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429;

const ERROR_TEXT: Record<ErrorStatus, string> = {
  400: 'Data outside the expected format (VALIDATION, with `details`)',
  401: 'Not signed in, or the session expired',
  403: "The user's role does not allow this route",
  404: 'Does not exist, or belongs to another family',
  409: 'Conflicts with the current state',
  422: 'A business rule prevented the action',
  429: 'Too many attempts in a short time',
};

export interface ApiRouteOptions {
  /** Uma frase em pt-BR: aparece no /docs e no tipo gerado do front. */
  summary: string;
  description?: string;
  /** Status de sucesso. Padrão: 200 (201 em @Post sem `status`). 204 = sem corpo. */
  status?: 200 | 201 | 204;
  /** Schema Zod da resposta de sucesso (obrigatório, salvo 204). */
  response?: z.ZodType;
  /** Erros possíveis além do 401 (que já entra sozinho, salvo `public`). */
  errors?: ErrorStatus[];
  /** Rota aberta (@Public()): não documenta 401. */
  public?: boolean;
}

/**
 * Documentação padrão de uma rota (ADR-0019). Use em TODA rota, no lugar de
 * @ApiOperation/@ApiOkResponse/@HttpCode soltos:
 *
 *   @Post(':id/start')
 *   @ApiRoute({ summary: 'Child starts the task', status: 200, response: occurrenceResponseSchema, errors: [404, 409] })
 *
 * O status informado também vira o @HttpCode da rota.
 */
export function ApiRoute(options: ApiRouteOptions): MethodDecorator {
  const decorators: (MethodDecorator | ClassDecorator)[] = [
    ApiOperation({
      summary: options.summary,
      description: options.description,
    }),
  ];
  const status = options.status ?? 200;
  if (options.status) decorators.push(HttpCode(options.status));

  if (status === 204) {
    decorators.push(
      ApiResponse({ status: 204, description: 'Done (no body)' }),
    );
  } else {
    if (!options.response)
      throw new Error(
        `ApiRoute("${options.summary}"): provide the response schema`,
      );
    decorators.push(
      ApiResponse({
        status,
        description: 'Success',
        standardSchema: options.response,
      }),
    );
  }

  const errors = new Set<ErrorStatus>(options.errors ?? []);
  if (!options.public) errors.add(401);
  for (const code of [...errors].sort((x, y) => x - y)) {
    decorators.push(
      ApiResponse({
        status: code,
        description: ERROR_TEXT[code],
        standardSchema: errorResponseSchema,
      }),
    );
  }
  return applyDecorators(...decorators) as MethodDecorator;
}
