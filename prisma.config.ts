import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Carrega o .env (se existir) sem depender do pacote dotenv.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
  },
});
