import { z } from 'zod';

export const createBonusSchema = z
  .object({
    amount: z.number().int().min(1, 'Dê ao menos 1 ponto').max(1000),
    /** Por que a criança ganhou ("Por ajudar a vó"). */
    note: z.string().trim().min(1, 'Conte o motivo do bônus').max(120),
  })
  .meta({ id: 'CreateBonus' });
export type CreateBonusInput = z.infer<typeof createBonusSchema>;
