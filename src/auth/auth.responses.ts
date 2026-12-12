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

/**
 * Resposta de cadastro, login e renovação: só os tokens. O JWT de acesso carrega apenas
 * o identificador (`sub`) e o papel (`role`); os dados do usuário vêm de `GET /auth/eu`.
 */
export const tokenPairSchema = z
  .object({
    tokenType: z.literal('Bearer'),
    accessToken: z.string(),
    /** Segundos até o token de acesso vencer. */
    expiresIn: z.number().int(),
    refreshToken: z.string(),
  })
  .meta({ id: 'Tokens' });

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
    tokenType: 'Bearer',
    accessToken: tokens.accessToken,
    expiresIn: tokens.expiresIn,
    refreshToken: tokens.refreshToken ?? '',
  };
}
