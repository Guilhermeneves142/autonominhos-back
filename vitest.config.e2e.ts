import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // One file at a time: they all use the same database, and `prisma dev` (PGlite)
    // cannot handle concurrent connections from several processes.
    fileParallelism: false,
    hookTimeout: 30_000,
  },
});
