import type { INestApplication } from '@nestjs/common';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ApiExceptionFilter } from './common/errors/api-exception.filter.js';
import { useZodPortuguese } from './common/zod-locale.js';
import type { Env } from './config/env.js';

/** Configuração da app compartilhada entre main.ts e os testes e2e. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.enableShutdownHooks();
  app.enableCors({
    origin: config
      .get('CORS_ORIGINS', { infer: true })
      .split(',')
      .map((o) => o.trim()),
  });
  // Valida @Body({ schema }) / @Param(..., { schema }) com Zod (Standard Schema), mensagens em pt-BR.
  useZodPortuguese();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // Um formato de erro só: { statusCode, code, message, details? } (ADR-0019).
  app.useGlobalFilters(new ApiExceptionFilter());

  // Contrato com o front (ADR-0018): UI em /docs, JSON em /docs-json.
  SwaggerModule.setup('docs', app, () => createOpenApiDocument(app));
}

/** Documento OpenAPI (também usado por `pnpm openapi`, que grava o openapi.json). */
export function createOpenApiDocument(app: INestApplication) {
  const openapi = new DocumentBuilder()
    .setTitle('Autonominhos API')
    .setDescription(
      'API do Autonominhos: famílias, tarefas, aprovações e pontos. Convenções na ADR-0019 do autonominhos-front.',
    )
    .setVersion(API_VERSION)
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, openapi);
}

/** Semver do contrato: suba o minor ao acrescentar rota/campo, o major ao quebrar. */
export const API_VERSION = '0.3.0';
