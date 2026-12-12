import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from './error-codes.js';

export interface ErrorDetail {
  /** Field path ("steps.0.label"); empty when the error is about the whole object. */
  path: string;
  message: string;
}

/**
 * The only error the API code throws. The global filter turns it into
 * `{ statusCode, code, message, details? }`. Message in pt-BR, gentle tone, blaming no one.
 *
 *   throw AppError.notFound('Tarefa não encontrada.');
 *   throw AppError.conflict('INVALID_TRANSITION', 'Essa tarefa já foi enviada.');
 *   throw AppError.unprocessable('INSUFFICIENT_BALANCE', 'Ainda faltam pontos para essa experiência.');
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
    return new AppError('NOT_FOUND', message, HttpStatus.NOT_FOUND);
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
    return new AppError('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static unauthorized(code: ErrorCode, message: string): AppError {
    return new AppError(code, message, HttpStatus.UNAUTHORIZED);
  }

  static badRequest(message: string, details?: ErrorDetail[]): AppError {
    return new AppError('VALIDATION', message, HttpStatus.BAD_REQUEST, details);
  }
}
