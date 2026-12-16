import { z } from 'zod';
import {
  atLeastOneField,
  civilDateSchema,
  timeSchema,
  uuidSchema,
} from '../common/http/schemas.js';

export const schoolEventKindSchema = z.enum(['exam', 'assignment', 'event']);

const fields = z.object({
  kind: schoolEventKindSchema,
  title: z.string().trim().min(1, 'Dê um título').max(120),
  /** Matéria ou detalhe ("Frações", "Trazer prato doce"). */
  subject: z.string().trim().min(1).max(120).nullable().optional(),
  date: civilDateSchema,
  time: timeSchema.nullable().optional(),
});

export const createSchoolEventSchema = fields
  .extend({ childId: uuidSchema })
  .meta({ id: 'CreateSchoolEvent' });
export type CreateSchoolEventInput = z.infer<typeof createSchoolEventSchema>;

/** O evento não muda de criança: apague e crie de novo. */
export const updateSchoolEventSchema = atLeastOneField(fields).meta({
  id: 'UpdateSchoolEvent',
});
export type UpdateSchoolEventInput = z.infer<typeof updateSchoolEventSchema>;

export const listSchoolEventsQuerySchema = z
  .object({
    childId: uuidSchema.optional(),
    /** Primeiro dia (padrão: hoje no fuso da família). */
    from: civilDateSchema.optional(),
    /** Último dia, inclusive (padrão: 30 dias depois de `from`). Máximo de 62 dias. */
    to: civilDateSchema.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: '`from` precisa vir antes de `to`',
    path: ['to'],
  });
export type ListSchoolEventsQuery = z.infer<typeof listSchoolEventsQuerySchema>;

export const syncSchoolEventsQuerySchema = z.object({
  /** Só uma criança (padrão: todas da família). */
  childId: uuidSchema.optional(),
});
export type SyncSchoolEventsQuery = z.infer<typeof syncSchoolEventsQuerySchema>;
