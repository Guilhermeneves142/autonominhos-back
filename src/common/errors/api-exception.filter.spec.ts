import {
  BadRequestException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  ApiExceptionFilter,
  validationDetails,
} from './api-exception.filter.js';
import { AppError } from './app-error.js';

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('x', {
    code,
    clientVersion: '7',
  });
}

describe('ApiExceptionFilter', () => {
  const filter = new ApiExceptionFilter();
  beforeAll(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('AppError goes out as thrown', () => {
    expect(
      filter.toBody(AppError.conflict('INVALID_TRANSITION', 'Já foi enviada.')),
    ).toEqual({
      statusCode: 409,
      code: 'INVALID_TRANSITION',
      message: 'Já foi enviada.',
    });
  });

  it('maps Prisma errors', () => {
    expect(filter.toBody(prismaError('P2002'))).toMatchObject({
      statusCode: 409,
      code: 'ALREADY_EXISTS',
    });
    expect(filter.toBody(prismaError('P2025'))).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
    });
    expect(filter.toBody(prismaError('P2003'))).toMatchObject({
      statusCode: 422,
      code: 'INVALID_REFERENCE',
    });
  });

  it('a validation error becomes details per field', () => {
    const error = new BadRequestException({
      message: ['name: Obrigatório', 'Envie ao menos um campo'],
    });
    expect(filter.toBody(error)).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION',
      details: [
        { path: 'name', message: 'Obrigatório' },
        { path: '', message: 'Envie ao menos um campo' },
      ],
    });
  });

  it('a framework HttpException gets the default pt-BR message', () => {
    expect(filter.toBody(new UnauthorizedException())).toMatchObject({
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    });
    expect(filter.toBody(new NotFoundException('Cannot GET /x'))).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Não encontramos o que você procurou.',
    });
  });

  it('any other error is a 500 without leaking detail', () => {
    const body = filter.toBody(new Error('senha do banco: hunter2'));
    expect(body).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
    expect(body.message).not.toContain('hunter2');
  });

  it('validationDetails ignores anything that is not a list of messages', () => {
    expect(validationDetails('texto')).toBeUndefined();
    expect(validationDetails({ message: 'um só' })).toBeUndefined();
  });
});
