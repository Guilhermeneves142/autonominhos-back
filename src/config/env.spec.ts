import { envSchema } from './env.js';

describe('envSchema', () => {
  it('aplica os padrões e converte a porta', () => {
    const env = envSchema.parse({ DATABASE_URL: 'postgres://x', JWT_SECRET: 's' });
    expect(env.PORT).toBe(3333);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toContain('http://localhost:3000');
  });

  it('recusa subir sem DATABASE_URL', () => {
    expect(() => envSchema.parse({ JWT_SECRET: 's' })).toThrow();
  });
});
