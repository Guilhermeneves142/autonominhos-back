import type { INestApplication } from '@nestjs/common';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ApiExceptionFilter } from './common/errors/api-exception.filter.js';
import { useZodPortuguese } from './common/zod-locale.js';
import type { Env } from './config/env.js';

/** App configuration shared between main.ts and the e2e tests. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.enableShutdownHooks();
  app.enableCors({
    origin: config
      .get('CORS_ORIGINS', { infer: true })
      .split(',')
      .map((o) => o.trim()),
  });
  // Validates @Body({ schema }) / @Param(..., { schema }) with Zod (Standard Schema), messages in pt-BR.
  useZodPortuguese();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // A single error format: { statusCode, code, message, details? } (ADR-0019).
  app.useGlobalFilters(new ApiExceptionFilter());

  // Contract with the front end (ADR-0018): UI at /docs, JSON at /docs-json.
  SwaggerModule.setup('docs', app, () => createOpenApiDocument(app));
}

/** OpenAPI document (also used by `pnpm openapi`, which writes openapi.json). */
export function createOpenApiDocument(app: INestApplication) {
  const openapi = new DocumentBuilder()
    .setTitle('Autonominhos API')
    .setDescription(
      'Autonominhos API: families, tasks, approvals and points. Conventions in ADR-0019 of autonominhos-front.',
    )
    .setVersion(API_VERSION)
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, openapi);
}

/** Contract semver: bump the minor when adding a route/field, the major when breaking one. */
export const API_VERSION = '0.5.0';
