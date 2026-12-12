import { z } from 'zod';

/** Environment variables the API accepts. The API does not start if one is wrong. */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  /** Signs the access tokens (HS256): at least 32 characters. `openssl rand -base64 32` generates one. */
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET precisa ter pelo menos 32 caracteres'),
  /** Origins allowed by CORS (comma-separated): Web and Expo Web. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:8081'),
});

export type Env = z.infer<typeof envSchema>;
