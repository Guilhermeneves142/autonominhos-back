import { z } from 'zod';
import { timezoneSchema } from '../common/http/schemas.js';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('E-mail inválido'));
export const passwordSchema = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres')
  .max(200);
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o seu nome')
  .max(80);

export const signUpSchema = z
  .object({
    familyName: z.string().trim().min(1, 'Informe o nome da família').max(80),
    displayName: displayNameSchema,
    email: emailSchema,
    password: passwordSchema,
    /** Fuso IANA da família. Padrão: America/Sao_Paulo. */
    timezone: timezoneSchema.optional(),
  })
  .meta({ id: 'SignUp' });
export type SignUpInput = z.infer<typeof signUpSchema>;

/** No login a senha não passa pelas regras de tamanho: senhas antigas continuam valendo. */
export const signInSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1).max(200),
  })
  .meta({ id: 'SignIn' });
export type SignInInput = z.infer<typeof signInSchema>;

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(1),
  })
  .meta({ id: 'RefreshToken' });
export type RefreshInput = z.infer<typeof refreshSchema>;
