// Gera o openapi.json (contrato com o front, ADR-0019) sem subir servidor nem tocar no banco:
//   pnpm openapi
// O front gera os tipos a partir dele (autonominhos-front: pnpm --filter @app/api gen).
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';

// O ConfigModule valida as variáveis ao importar o AppModule: valores de mentira bastam aqui
// (o Prisma só conecta na primeira consulta, que não acontece).
process.env.DATABASE_URL ??=
  'postgresql://openapi:openapi@localhost:5432/openapi';
process.env.JWT_SECRET ??= 'somente-para-gerar-o-documento-openapi';

const { AppModule } = await import('./app.module.js');
const { createOpenApiDocument } = await import('./app.setup.js');

const app = await NestFactory.create(AppModule, { logger: ['error'] });
const document = createOpenApiDocument(app);
writeFileSync('openapi.json', `${JSON.stringify(document, null, 2)}\n`);
await app.close();
console.log(
  `openapi.json generated: ${Object.keys(document.paths).length} routes, version ${document.info.version}.`,
);
