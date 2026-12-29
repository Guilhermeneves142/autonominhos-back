import { z } from 'zod';
import { uuidSchema } from '../common/http/schemas.js';

export const createPairingSchema = z
  .object({ childId: uuidSchema })
  .meta({ id: 'CreatePairing' });
export type CreatePairingInput = z.infer<typeof createPairingSchema>;

export const claimPairingSchema = z
  .object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'O código tem 6 números'),
    /** Como o aparelho aparece para a família ("Tablet da sala"). */
    deviceName: z.string().trim().min(1).max(60).optional(),
  })
  .meta({ id: 'ClaimPairing' });
export type ClaimPairingInput = z.infer<typeof claimPairingSchema>;
