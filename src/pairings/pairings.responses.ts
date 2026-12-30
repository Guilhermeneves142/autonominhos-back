import { z } from 'zod';
import { listSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';

/** Só a criação devolve o código: depois disso a API guarda apenas o hash. */
export const pairingCodeSchema = z
  .object({
    id: uuidSchema,
    childId: uuidSchema,
    code: z.string(),
    expiresAt: instantSchema,
  })
  .meta({ id: 'PairingCode' });
export type PairingCodeResponse = z.infer<typeof pairingCodeSchema>;

export const pairedDeviceSchema = z
  .object({
    id: uuidSchema,
    childId: uuidSchema,
    deviceName: z.string().nullable(),
    pairedAt: instantSchema,
  })
  .meta({ id: 'PairedDevice' });
export type PairedDeviceResponse = z.infer<typeof pairedDeviceSchema>;

export const pairedDeviceListSchema = listSchema(
  pairedDeviceSchema,
  'PairedDeviceList',
);
