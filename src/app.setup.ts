import type { INestApplication } from '@nestjs/common';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { Env } from './config/env.js';

/** Configuração da app compartilhada entre main.ts e os testes e2e. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  app.enableShutdownHooks();
  app.enableCors({
    origin: config.get('CORS_ORIGINS', { infer: true }).split(',').map((o) => o.trim()),
  });
  // Valida @Body({ schema }) / @Param(..., { schema }) com Zod (Standard Schema).
  app.useGlobalPipes(new StandardSchemaValidationPipe());

  // Contrato com o front (ADR-0018): UI em /docs, JSON em /docs-json.
  const openapi = new DocumentBuilder()
    .setTitle('Autonominhos API')
    .setDescription('API do Autonominhos: famílias, tarefas, aprovações e pontos.')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, openapi));
}
