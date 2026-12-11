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

/** Mensagem padrão (pt-BR) por status, para erros que não vieram de um AppError. */
const DEFAULTS: Record<number, { code: ErrorCode; message: string }> = {
  400: {
    code: 'VALIDACAO',
    message: 'Alguns dados não estão certos. Confira e tente de novo.',
  },
  401: {
    code: 'NAO_AUTENTICADO',
    message: 'Sua sessão acabou. Entre de novo para continuar.',
  },
  403: {
    code: 'SEM_PERMISSAO',
    message: 'Você não tem permissão para fazer isso.',
  },
  404: {
    code: 'NAO_ENCONTRADO',
    message: 'Não encontramos o que você procurou.',
  },
  409: {
    code: 'CONFLITO',
    message: 'Isso mudou enquanto você mexia. Atualize e tente de novo.',
  },
  413: { code: 'CORPO_GRANDE_DEMAIS', message: 'O envio é grande demais.' },
  422: {
    code: 'REGRA_DE_NEGOCIO',
    message: 'Não foi possível fazer isso agora.',
  },
  429: {
    code: 'MUITAS_REQUISICOES',
    message: 'Muitas tentativas seguidas. Espere um pouco.',
  },
  503: {
    code: 'SERVICO_INDISPONIVEL',
    message: 'O serviço está fora do ar. Tente em instantes.',
  },
};
const INTERNAL = {
  code: 'ERRO_INTERNO' as const,
  message: 'Algo deu errado do nosso lado. Tente de novo em instantes.',
};

/**
 * Filtro global (registrado em configureApp): toda resposta de erro sai como
 * `{ statusCode, code, message, details? }`.
 *
 * - AppError: sai como foi lançado.
 * - Validação (StandardSchemaValidationPipe): 400 VALIDACAO com `details` por campo.
 * - Prisma: P2002 → 409 JA_EXISTE, P2025 → 404 NAO_ENCONTRADO, P2003 → 422 REFERENCIA_INVALIDA.
 * - Outras HttpException (guard, roteador, body parser): status mantido, mensagem padrão em pt-BR.
 * - Qualquer outra coisa: 500 genérico, com log (sem vazar detalhe).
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
          code: 'VALIDACAO',
          message: DEFAULTS[400].message,
        };
  }
}

const PRISMA_ERRORS: Record<string, ErrorResponse> = {
  P2002: {
    statusCode: 409,
    code: 'JA_EXISTE',
    message: 'Isso já está cadastrado.',
  },
  P2025: {
    statusCode: 404,
    code: 'NAO_ENCONTRADO',
    message: 'Não encontramos o que você procurou.',
  },
  P2003: {
    statusCode: 422,
    code: 'REFERENCIA_INVALIDA',
    message: 'Algum item escolhido não existe mais. Atualize e tente de novo.',
  },
};

/**
 * O StandardSchemaValidationPipe responde `message: ["campo: mensagem", ...]`.
 * Transforma em `[{ path, message }]`. Devolve undefined se não for erro de validação.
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
