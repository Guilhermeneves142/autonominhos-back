import { z } from 'zod';
import { uuidSchema } from '../common/http/schemas.js';
import type { AuthUser, ChildUser, GuardianUser } from './auth.types.js';

export const guardianUserSchema = z
  .object({
    role: z.literal('responsavel'),
    id: uuidSchema,
    familyId: uuidSchema,
    email: z.email(),
    name: z.string(),
  })
  .meta({ id: 'UsuarioResponsavel' });

export const childUserSchema = z
  .object({
    role: z.literal('crianca'),
    id: uuidSchema,
    childId: uuidSchema,
    familyId: uuidSchema,
    name: z.string(),
    pairingId: uuidSchema,
  })
  .meta({ id: 'UsuarioCrianca' });

export const authUserSchema = z
  .discriminatedUnion('role', [guardianUserSchema, childUserSchema])
  .meta({ id: 'Usuario' });

export const tokenPairSchema = z
  .object({
    accessToken: z.string(),
    /** Segundos até o token de acesso vencer. */
    expiresIn: z.number().int(),
    refreshToken: z.string(),
  })
  .meta({ id: 'Tokens' });

export const sessionSchema = z
  .object({ user: guardianUserSchema, tokens: tokenPairSchema })
  .meta({ id: 'Sessao' });

export type SessionResponse = z.infer<typeof sessionSchema>;
export type TokenPairResponse = z.infer<typeof tokenPairSchema>;

/** Copia só os campos do contrato (o objeto do provider pode ganhar outros). */
export function toAuthUserResponse(
  user: AuthUser,
): z.infer<typeof authUserSchema> {
  if (user.role === 'crianca') {
    const { role, id, childId, familyId, name, pairingId }: ChildUser = user;
    return { role, id, childId, familyId, name, pairingId };
  }
  const { role, id, familyId, email, name }: GuardianUser = user;
  return { role, id, familyId, email, name };
}

export function toTokenPairResponse(tokens: {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
}): TokenPairResponse {
  return {
    accessToken: tokens.accessToken,
    expiresIn: tokens.expiresIn,
    refreshToken: tokens.refreshToken ?? '',
  };
}
