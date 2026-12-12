// Generates openapi.json (the contract with the front end, ADR-0019) without starting a server or touching the database:
//   pnpm openapi
// The front end generates its types from it (autonominhos-front: pnpm --filter @app/api gen).
import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';

// The ConfigModule validates the variables when AppModule is imported: fake values are enough here
// (Prisma only connects on the first query, which never happens).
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
