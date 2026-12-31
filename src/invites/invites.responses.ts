import { z } from 'zod';
import { listSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';

export const inviteSelect = {
  id: true,
  email: true,
  expiresAt: true,
  createdAt: true,
} as const;

export const inviteResponseSchema = z
  .object({
    id: uuidSchema,
    email: z.email(),
    expiresAt: instantSchema,
    createdAt: instantSchema,
  })
  .meta({ id: 'Invite' });
export type InviteResponse = z.infer<typeof inviteResponseSchema>;

export const inviteListSchema = listSchema(inviteResponseSchema, 'InviteList');

/** Só a criação devolve o token: depois disso a API guarda apenas o hash. */
export const createdInviteSchema = inviteResponseSchema
  .extend({ token: z.string() })
  .meta({ id: 'CreatedInvite' });
export type CreatedInviteResponse = z.infer<typeof createdInviteSchema>;

/** O que a pessoa convidada vê antes de aceitar. */
export const invitePreviewSchema = z
  .object({
    familyName: z.string(),
    email: z.email(),
    invitedByName: z.string().nullable(),
    expiresAt: instantSchema,
  })
  .meta({ id: 'InvitePreview' });
export type InvitePreviewResponse = z.infer<typeof invitePreviewSchema>;

export function toInviteResponse(row: {
  id: string;
  email: string;
  expiresAt: Date;
  createdAt: Date;
}): InviteResponse {
  return {
    id: row.id,
    email: row.email,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}
