import { z } from 'zod';
import {
  displayNameSchema,
  emailSchema,
  passwordSchema,
} from '../auth/auth.schemas.js';

export const createInviteSchema = z
  .object({ email: emailSchema })
  .meta({ id: 'CreateInvite' });
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

const token = z.string().trim().min(1).max(200);

/** O token vai no corpo, e não na URL, para não ficar em log de servidor ou proxy. */
export const lookupInviteSchema = z
  .object({ token })
  .meta({ id: 'LookupInvite' });
export type LookupInviteInput = z.infer<typeof lookupInviteSchema>;

export const acceptInviteSchema = z
  .object({ token, displayName: displayNameSchema, password: passwordSchema })
  .meta({ id: 'AcceptInvite' });
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
