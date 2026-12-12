import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Carrega o .env (se existir) sem depender do pacote dotenv.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? '',
    // O `prisma dev` usa o banco template1: o banco sombra (usado pelo migrate dev) precisa ser outro.
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined,
  },
});
