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

  it('AppError sai como foi lançado', () => {
    expect(
      filter.toBody(AppError.conflict('TRANSICAO_INVALIDA', 'Já foi enviada.')),
    ).toEqual({
      statusCode: 409,
      code: 'TRANSICAO_INVALIDA',
      message: 'Já foi enviada.',
    });
  });

  it('mapeia erros do Prisma', () => {
    expect(filter.toBody(prismaError('P2002'))).toMatchObject({
      statusCode: 409,
      code: 'JA_EXISTE',
    });
    expect(filter.toBody(prismaError('P2025'))).toMatchObject({
      statusCode: 404,
      code: 'NAO_ENCONTRADO',
    });
    expect(filter.toBody(prismaError('P2003'))).toMatchObject({
      statusCode: 422,
      code: 'REFERENCIA_INVALIDA',
    });
  });

  it('erro de validação vira details por campo', () => {
    const error = new BadRequestException({
      message: ['name: Obrigatório', 'Envie ao menos um campo'],
    });
    expect(filter.toBody(error)).toMatchObject({
      statusCode: 400,
      code: 'VALIDACAO',
      details: [
        { path: 'name', message: 'Obrigatório' },
        { path: '', message: 'Envie ao menos um campo' },
      ],
    });
  });

  it('HttpException do framework ganha mensagem padrão em pt-BR', () => {
    expect(filter.toBody(new UnauthorizedException())).toMatchObject({
      statusCode: 401,
      code: 'NAO_AUTENTICADO',
    });
    expect(filter.toBody(new NotFoundException('Cannot GET /x'))).toEqual({
      statusCode: 404,
      code: 'NAO_ENCONTRADO',
      message: 'Não encontramos o que você procurou.',
    });
  });

  it('qualquer outro erro é 500 sem vazar detalhe', () => {
    const body = filter.toBody(new Error('senha do banco: hunter2'));
    expect(body).toMatchObject({ statusCode: 500, code: 'ERRO_INTERNO' });
    expect(body.message).not.toContain('hunter2');
  });

  it('validationDetails ignora o que não é lista de mensagens', () => {
    expect(validationDetails('texto')).toBeUndefined();
    expect(validationDetails({ message: 'um só' })).toBeUndefined();
  });
});
