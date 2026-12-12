import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { AuthenticationError } from '@nestjs/authentication';
import type { Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import { AppError, type ErrorDetail } from './app-error.js';
import type { ErrorCode } from './error-codes.js';
import type { ErrorResponse } from './error-response.js';

/** Default message (pt-BR) per status, for errors that did not come from an AppError. */
const DEFAULTS: Record<number, { code: ErrorCode; message: string }> = {
  400: {
    code: 'VALIDATION',
    message: 'Alguns dados não estão certos. Confira e tente de novo.',
  },
  401: {
    code: 'UNAUTHENTICATED',
    message: 'Sua sessão acabou. Entre de novo para continuar.',
  },
  403: {
    code: 'FORBIDDEN',
    message: 'Você não tem permissão para fazer isso.',
  },
  404: {
    code: 'NOT_FOUND',
    message: 'Não encontramos o que você procurou.',
  },
  409: {
    code: 'CONFLICT',
    message: 'Isso mudou enquanto você mexia. Atualize e tente de novo.',
  },
  413: { code: 'PAYLOAD_TOO_LARGE', message: 'O envio é grande demais.' },
  422: {
    code: 'BUSINESS_RULE',
    message: 'Não foi possível fazer isso agora.',
  },
  429: {
    code: 'TOO_MANY_REQUESTS',
    message: 'Muitas tentativas seguidas. Espere um pouco.',
  },
  503: {
    code: 'SERVICE_UNAVAILABLE',
    message: 'O serviço está fora do ar. Tente em instantes.',
  },
};
const INTERNAL = {
  code: 'INTERNAL_ERROR' as const,
  message: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
};

/**
 * Global filter (registered in configureApp): every error response comes out as
 * `{ statusCode, code, message, details? }`.
 *
 * - AppError: goes out as thrown.
 * - Validation (StandardSchemaValidationPipe): 400 VALIDATION with `details` per field.
 * - Prisma: P2002 → 409 ALREADY_EXISTS, P2025 → 404 NOT_FOUND, P2003 → 422 INVALID_REFERENCE.
 * - Other HttpExceptions (guard, router, body parser): status kept, default message in pt-BR.
 * - Anything else: generic 500, logged (without leaking detail).
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const body = this.toBody(exception);
    res.status(body.statusCode).json(body);
  }

  toBody(exception: unknown): ErrorResponse {
    if (exception instanceof AppError) {
      return {
        statusCode: exception.getStatus(),
        code: exception.code,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = PRISMA_ERRORS[exception.code];
      if (mapped) return mapped;
      this.logger.error(
        `Prisma ${exception.code}: ${exception.message}`,
        JSON.stringify(exception.meta),
      );
      return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, ...INTERNAL };
    }

    if (exception instanceof AuthenticationError) {
      return this.byStatus(exception.status);
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status === 400) {
        const details = validationDetails(exception.getResponse());
        if (details) {
          return { ...this.byStatus(400), details };
        }
      }
      if (status < 500 || status === 503) return this.byStatus(status);
    }

    this.logger.error(
      exception instanceof Error
        ? (exception.stack ?? exception.message)
        : exception,
    );
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, ...INTERNAL };
  }

  private byStatus(status: number): ErrorResponse {
    const known = DEFAULTS[status];
    if (known) return { statusCode: status, ...known };
    return status >= 500
      ? { statusCode: status, ...INTERNAL }
      : {
          statusCode: status,
          code: 'VALIDATION',
          message: DEFAULTS[400].message,
        };
  }
}

const PRISMA_ERRORS: Record<string, ErrorResponse> = {
  P2002: {
    statusCode: 409,
    code: 'ALREADY_EXISTS',
    message: 'Isso já está cadastrado.',
  },
  P2025: {
    statusCode: 404,
    code: 'NOT_FOUND',
    message: 'Não encontramos o que você procurou.',
  },
  P2003: {
    statusCode: 422,
    code: 'INVALID_REFERENCE',
    message: 'Algum item escolhido não existe mais. Atualize e tente de novo.',
  },
};

/**
 * The StandardSchemaValidationPipe answers `message: ["field: message", ...]`.
 * Turns that into `[{ path, message }]`. Returns undefined if it is not a validation error.
 */
export function validationDetails(
  response: unknown,
): ErrorDetail[] | undefined {
  if (typeof response !== 'object' || response === null) return undefined;
  const message = (response as { message?: unknown }).message;
  if (!Array.isArray(message) || !message.every((m) => typeof m === 'string'))
    return undefined;
  return message.map((line) => {
    const i = line.indexOf(': ');
    return i > 0
      ? { path: line.slice(0, i), message: line.slice(i + 2) }
      : { path: '', message: line };
  });
}
