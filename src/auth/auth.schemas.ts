import { z } from 'zod';
import { timezoneSchema } from '../common/http/schemas.js';

const email = z.string().trim().toLowerCase().pipe(z.email('E-mail inválido'));
const password = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres')
  .max(200);

export const signUpSchema = z
  .object({
    familyName: z.string().trim().min(1, 'Informe o nome da família').max(80),
    displayName: z.string().trim().min(1, 'Informe o seu nome').max(80),
    email,
    password,
    /** Fuso IANA da família. Padrão: America/Sao_Paulo. */
    timezone: timezoneSchema.optional(),
  })
  .meta({ id: 'Cadastro' });
export type SignUpInput = z.infer<typeof signUpSchema>;

/** No login a senha não passa pelas regras de tamanho: senhas antigas continuam valendo. */
export const signInSchema = z
  .object({
    email,
    password: z.string().min(1).max(200),
  })
  .meta({ id: 'Entrar' });
export type SignInInput = z.infer<typeof signInSchema>;

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .meta({ id: 'RefreshToken' });
export type RefreshInput = z.infer<typeof refreshSchema>;
