import { z } from 'zod';

/** Schema building blocks reused by every module (input and output). */

export const uuidSchema = z.uuid('Use um identificador válido');

/** Instant: ISO 8601 in UTC, with `Z` ("2026-12-11T13:00:00.000Z"). */
export const instantSchema = z.iso.datetime();

/** Civil day in the family's time zone: "YYYY-MM-DD". */
export const civilDateSchema = z.iso.date('Use a data no formato AAAA-MM-DD');

/** Local time: "HH:MM" (24 h). */
export const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o horário no formato HH:MM');

/** IANA time zone ("America/Sao_Paulo"). */
export const timezoneSchema = z
  .string()
  .refine(
    (tz) => Intl.supportedValuesOf('timeZone').includes(tz) || tz === 'UTC',
    'Fuso horário desconhecido',
  );

/** Lucide icon name (IconName in the front end). */
export const iconSchema = z.string().trim().min(1).max(40);

/** `?something=true|false` in the query: z.coerce.boolean() would turn "false" into true. */
export const queryBoolean = z.stringbool();

/** PATCH: requires at least one field. */
export function atLeastOneField<T extends z.core.$ZodLooseShape>(
  schema: z.ZodObject<T>,
) {
  return schema.partial().refine((value) => Object.keys(value).length > 0, {
    message: 'Envie ao menos um campo para alterar',
  });
}

/** The routes' `:id` parameter. */
export const idParam = { schema: uuidSchema } as const;
