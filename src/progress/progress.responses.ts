import { z } from 'zod';
import { civilDateSchema, uuidSchema } from '../common/http/schemas.js';
import { ACHIEVEMENT_CODES } from './progress.rules.js';

const count = z.number().int();

const skillSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  icon: z.string(),
  description: z.string(),
});

/** "Meu progresso" (C05): o XP só cresce; trocar pontos não mexe nele. */
export const progressResponseSchema = z
  .object({
    childId: uuidSchema,
    skills: z.array(
      z.object({
        skill: skillSchema,
        /** Tarefas concluídas ligadas à habilidade (R9). */
        xp: count,
        /** 0 "Descobrindo" · 1 "Praticando" · 2 "Consigo sozinho" · 3 "Ensino os outros". */
        level: count,
      }),
    ),
    achievements: z.array(
      z.object({ code: z.enum(ACHIEVEMENT_CODES), earned: z.boolean() }),
    ),
  })
  .meta({ id: 'ChildProgress' });
export type ProgressResponse = z.infer<typeof progressResponseSchema>;

const dayFields = {
  done: count,
  waiting: count,
  /** Só até hoje: o que ainda vem não é pendência. */
  pending: count,
  total: count,
};

/** Painel da semana de uma criança (P01), de segunda a domingo. */
export const weekResponseSchema = z
  .object({
    childId: uuidSchema,
    from: civilDateSchema,
    to: civilDateSchema,
    today: civilDateSchema,
    ...dayFields,
    byDay: z.array(z.object({ date: civilDateSchema, ...dayFields })),
    /** Habilidades praticadas na semana, da mais para a menos. */
    skills: z.array(
      z.object({
        skill: skillSchema.pick({ id: true, name: true, icon: true }),
        done: count,
      }),
    ),
    /** Onde a criança mais precisou de apoio na semana (até 3). Vazio no aparelho da criança. */
    needsSupport: z.array(
      z.object({
        templateId: uuidSchema,
        title: z.string(),
        icon: z.string(),
        /** Pedidos de ajuda. */
        helpRequests: count,
        /** Vezes em que voltou para tentar de novo. */
        retries: count,
      }),
    ),
  })
  .meta({ id: 'ChildWeek' });
export type WeekResponse = z.infer<typeof weekResponseSchema>;
