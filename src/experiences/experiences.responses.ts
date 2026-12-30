import { z } from 'zod';
import { listSchema, pageSchema } from '../common/http/pagination.js';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Espelha `Experience` do @app/domain. */
export const experienceResponseSchema = z
  .object({
    id: uuidSchema,
    title: z.string(),
    icon: z.string(),
    description: z.string().nullable(),
    /** Em pontos. 0 só enquanto é sugestão. */
    cost: z.number().int(),
    /** `suggested`: ideia da criança esperando um responsável definir o custo. */
    status: z.enum(['active', 'suggested']),
    suggestedByChildId: uuidSchema.nullable(),
  })
  .meta({ id: 'Experience' });
export type ExperienceResponse = z.infer<typeof experienceResponseSchema>;
export const experienceListSchema = listSchema(
  experienceResponseSchema,
  'ExperienceList',
);

export const experienceSelect = {
  id: true,
  title: true,
  icon: true,
  description: true,
  cost: true,
  status: true,
  suggestedByChildId: true,
} as const satisfies Prisma.ExperienceSelect;

export function toExperienceResponse(
  row: Prisma.ExperienceGetPayload<{ select: typeof experienceSelect }>,
): ExperienceResponse {
  return {
    id: row.id,
    title: row.title,
    icon: row.icon,
    description: row.description,
    cost: row.cost,
    status: row.status,
    suggestedByChildId: row.suggestedByChildId,
  };
}

/** Espelha `Redemption` do @app/domain, com o resumo da experiência (que pode já ter saído da loja). */
export const redemptionResponseSchema = z
  .object({
    id: uuidSchema,
    childId: uuidSchema,
    experienceId: uuidSchema,
    experience: z.object({ title: z.string(), icon: z.string() }),
    /** Custo no momento da troca. */
    cost: z.number().int(),
    status: z.enum(['pending', 'fulfilled']),
    createdAt: instantSchema,
    fulfilledAt: instantSchema.nullable(),
  })
  .meta({ id: 'Redemption' });
export type RedemptionResponse = z.infer<typeof redemptionResponseSchema>;
export const redemptionPageSchema = pageSchema(
  redemptionResponseSchema,
  'RedemptionPage',
);

export const redemptionSelect = {
  id: true,
  childId: true,
  experienceId: true,
  experience: { select: { title: true, icon: true } },
  cost: true,
  status: true,
  createdAt: true,
  fulfilledAt: true,
} as const satisfies Prisma.RedemptionSelect;

export function toRedemptionResponse(
  row: Prisma.RedemptionGetPayload<{ select: typeof redemptionSelect }>,
): RedemptionResponse {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    fulfilledAt: row.fulfilledAt?.toISOString() ?? null,
  };
}
