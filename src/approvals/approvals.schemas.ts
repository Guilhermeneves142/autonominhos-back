import { z } from 'zod';
import { uuidSchema } from '../common/http/schemas.js';

/** Lote máximo: cabe com folga numa transação. */
export const MAX_BATCH = 50;

export const approveSchema = z
  .object({
    /** Uma (1 toque) ou várias (lote). */
    occurrenceIds: z
      .array(uuidSchema)
      .min(1, 'Escolha ao menos uma tarefa')
      .max(MAX_BATCH, `Aprove no máximo ${MAX_BATCH} tarefas de cada vez`)
      .refine((ids) => new Set(ids).size === ids.length, 'Tarefa repetida'),
  })
  .meta({ id: 'ApproveTasks' });
export type ApproveInput = z.infer<typeof approveSchema>;

export const sendBackSchema = z
  .object({
    /** Recado de encorajamento: a criança lê antes de tentar de novo. */
    note: z.string().trim().min(1, 'Escreva um recado para a criança').max(300),
  })
  .meta({ id: 'SendBackTask' });
export type SendBackInput = z.infer<typeof sendBackSchema>;
