import { z } from 'zod';

/** Blocos de schema reutilizados por todos os módulos (entrada e saída). */

export const uuidSchema = z.uuid('Use um identificador válido');

/** Instante: ISO 8601 em UTC, com `Z` ("2026-12-11T13:00:00.000Z"). */
export const instantSchema = z.iso.datetime();

/** Dia civil no fuso da família: "YYYY-MM-DD". */
export const civilDateSchema = z.iso.date('Use a data no formato AAAA-MM-DD');

/** Horário local: "HH:MM" (24 h). */
export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o horário no formato HH:MM');

/** Fuso IANA ("America/Sao_Paulo"). */
export const timezoneSchema = z
  .string()
  .refine(
    (tz) => Intl.supportedValuesOf('timeZone').includes(tz) || tz === 'UTC',
    'Fuso horário desconhecido',
  );

/** Nome do ícone Lucide (IconName no front). */
export const iconSchema = z.string().trim().min(1).max(40);

/** `?algo=true|false` na query: z.coerce.boolean() transformaria "false" em true. */
export const queryBoolean = z.stringbool();

/** PATCH: exige ao menos um campo. */
export function atLeastOneField<T extends z.core.$ZodLooseShape>(
  schema: z.ZodObject<T>,
) {
  return schema.partial().refine((value) => Object.keys(value).length > 0, {
    message: 'Envie ao menos um campo para alterar',
  });
}

/** Parâmetro `:id` das rotas. */
export const idParam = { schema: uuidSchema } as const;
