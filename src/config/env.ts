import { z } from 'zod';

/** Variáveis de ambiente aceitas pela API. A API não sobe se alguma estiver errada. */
export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3333),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  JWT_SECRET: z.string().min(1, 'JWT_SECRET é obrigatória'),
  /** Origens liberadas no CORS (separadas por vírgula): Web e Expo Web. */
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:8081'),
});

export type Env = z.infer<typeof envSchema>;
