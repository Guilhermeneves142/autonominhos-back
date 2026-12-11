import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from './error-codes.js';

export interface ErrorDetail {
  /** Caminho do campo ("steps.0.label"); vazio quando o erro é do objeto todo. */
  path: string;
  message: string;
}

/**
 * Único erro que o código da API lança. O filtro global transforma em
 * `{ statusCode, code, message, details? }`. Mensagem em pt-BR, tom gentil, sem culpar ninguém.
 *
 *   throw AppError.notFound('Tarefa não encontrada.');
 *   throw AppError.conflict('TRANSICAO_INVALIDA', 'Essa tarefa já foi enviada.');
 *   throw AppError.unprocessable('SALDO_INSUFICIENTE', 'Ainda faltam pontos para essa experiência.');
 */
export class AppError extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    status: number,
    readonly details?: ErrorDetail[],
  ) {
    super(message, status);
  }

  static notFound(message: string): AppError {
    return new AppError('NAO_ENCONTRADO', message, HttpStatus.NOT_FOUND);
  }

  static conflict(code: ErrorCode, message: string): AppError {
    return new AppError(code, message, HttpStatus.CONFLICT);
  }

  static unprocessable(
    code: ErrorCode,
    message: string,
    details?: ErrorDetail[],
  ): AppError {
    return new AppError(
      code,
      message,
      HttpStatus.UNPROCESSABLE_ENTITY,
      details,
    );
  }

  static forbidden(
    message = 'Você não tem permissão para fazer isso.',
  ): AppError {
    return new AppError('SEM_PERMISSAO', message, HttpStatus.FORBIDDEN);
  }

  static unauthorized(code: ErrorCode, message: string): AppError {
    return new AppError(code, message, HttpStatus.UNAUTHORIZED);
  }

  static badRequest(message: string, details?: ErrorDetail[]): AppError {
    return new AppError('VALIDACAO', message, HttpStatus.BAD_REQUEST, details);
  }
}
