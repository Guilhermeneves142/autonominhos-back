import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AppError } from '../errors/app-error.js';
import { uuidSchema } from './schemas.js';

export const IDEMPOTENCY_HEADER = 'idempotency-key';

/**
 * Header `Idempotency-Key` (uuid gerado pelo cliente) para ações que não são
 * idempotentes por natureza: trocar pontos, dar bônus (ADR-0019).
 * O service usa a chave como id do registro (ou `refId` no extrato): repetir a
 * mesma chave devolve o resultado da primeira vez, sem efeito novo.
 *
 *   @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'uuid gerado pelo app' })
 *   redeem(@IdempotencyKey() key: string, ...) {}
 */
export const IdempotencyKey = createParamDecorator(
  (_: unknown, context: ExecutionContext): string => {
    const raw = context
      .switchToHttp()
      .getRequest<Request>()
      .header(IDEMPOTENCY_HEADER);
    const parsed = uuidSchema.safeParse(raw);
    if (!parsed.success) {
      throw AppError.badRequest('Envie o header Idempotency-Key com um uuid.', [
        { path: 'Idempotency-Key', message: 'Obrigatório (uuid)' },
      ]);
    }
    return parsed.data;
  },
);
