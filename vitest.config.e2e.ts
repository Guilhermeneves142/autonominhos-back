import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Um arquivo por vez: todos usam o mesmo banco, e o `prisma dev` (PGlite)
    // não aguenta conexões concorrentes de vários processos.
    fileParallelism: false,
    hookTimeout: 30_000,
  },
});
