import { z } from 'zod';
import { uuidSchema } from '../common/http/schemas.js';
import type { AuthUser, ChildUser, GuardianUser } from './auth.types.js';

export const guardianUserSchema = z
  .object({
    role: z.literal('guardian'),
    id: uuidSchema,
    familyId: uuidSchema,
    email: z.email(),
    name: z.string(),
  })
  .meta({ id: 'GuardianUser' });

export const childUserSchema = z
  .object({
    role: z.literal('child'),
    id: uuidSchema,
    childId: uuidSchema,
    familyId: uuidSchema,
    name: z.string(),
    pairingId: uuidSchema,
  })
  .meta({ id: 'ChildUser' });

export const authUserSchema = z
  .discriminatedUnion('role', [guardianUserSchema, childUserSchema])
  .meta({ id: 'User' });

/**
 * Response of sign-up, sign-in and refresh: tokens only. The access JWT carries just
 * the identifier (`sub`) and the role (`role`); user data comes from `GET /auth/me`.
 */
export const tokenPairSchema = z
  .object({
    tokenType: z.literal('Bearer'),
    accessToken: z.string(),
    /** Seconds until the access token expires. */
    expiresIn: z.number().int(),
    refreshToken: z.string(),
  })
  .meta({ id: 'Tokens' });

export type TokenPairResponse = z.infer<typeof tokenPairSchema>;

/** Copies only the contract's fields (the provider's object may gain others). */
export function toAuthUserResponse(
  user: AuthUser,
): z.infer<typeof authUserSchema> {
  if (user.role === 'child') {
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
