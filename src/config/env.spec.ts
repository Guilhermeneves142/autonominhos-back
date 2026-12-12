import { envSchema } from './env.js';

describe('envSchema', () => {
  it('applies the defaults and converts the port', () => {
    const env = envSchema.parse({
      DATABASE_URL: 'postgres://x',
      JWT_SECRET: 'x'.repeat(32),
    });
    expect(env.PORT).toBe(3333);
    expect(env.NODE_ENV).toBe('development');
    expect(env.CORS_ORIGINS).toContain('http://localhost:3000');
  });

  it('refuses to start without DATABASE_URL', () => {
    expect(() => envSchema.parse({ JWT_SECRET: 'x'.repeat(32) })).toThrow();
  });

  it('refuses a short JWT_SECRET', () => {
    expect(() =>
      envSchema.parse({ DATABASE_URL: 'postgres://x', JWT_SECRET: 'curto' }),
    ).toThrow();
  });
});
