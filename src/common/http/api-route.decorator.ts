import { applyDecorators, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { z } from 'zod';
import { errorResponseSchema } from '../errors/error-response.js';

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422;

const ERROR_TEXT: Record<ErrorStatus, string> = {
  400: 'Dados fora do formato (VALIDACAO, com `details`)',
  401: 'Sem login ou sessão vencida',
  403: 'O papel do usuário não permite esta rota',
  404: 'Não existe, ou é de outra família',
  409: 'Conflito com o estado atual',
  422: 'Regra de negócio impediu a ação',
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
 *   @Post(':id/iniciar')
 *   @ApiRoute({ summary: 'Criança começa a tarefa', status: 200, response: occurrenceResponseSchema, errors: [404, 409] })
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
      ApiResponse({ status: 204, description: 'Feito (sem corpo)' }),
    );
  } else {
    if (!options.response)
      throw new Error(
        `ApiRoute("${options.summary}"): informe o schema de resposta`,
      );
    decorators.push(
      ApiResponse({
        status,
        description: 'Sucesso',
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
