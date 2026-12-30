import { z } from 'zod';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import { listSchema, pageSchema } from '../common/http/pagination.js';

/** Campos de banco que a resposta usa: o service seleciona exatamente isto. */
export const childSelect = {
  id: true,
  name: true,
  birthYear: true,
  schoolGrade: true,
  avatar: true,
  color: true,
  createdAt: true,
} as const;

export const childResponseSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    birthYear: z.number().int(),
    grade: z.string(),
    avatar: z.string(),
    color: z.string(),
    createdAt: instantSchema,
  })
  .meta({ id: 'Child' });
export type ChildResponse = z.infer<typeof childResponseSchema>;

export const childListSchema = listSchema(childResponseSchema, 'ChildList');

export const guardianSummarySchema = z
  .object({ id: uuidSchema, name: z.string(), email: z.email() })
  .meta({ id: 'GuardianSummary' });

export const familyResponseSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    timezone: z.string(),
    guardians: z.array(guardianSummarySchema),
    children: z.array(childResponseSchema),
  })
  .meta({ id: 'Family' });
export type FamilyResponse = z.infer<typeof familyResponseSchema>;

export const historyEntrySchema = z
  .object({
    id: uuidSchema,
    /** Nulo quando foi o sistema, ou quando o responsável saiu da família. */
    guardianName: z.string().nullable(),
    /** Código estável ("task.created"). */
    action: z.string(),
    /** Frase em pt-BR para a tela. */
    summary: z.string(),
    createdAt: instantSchema,
  })
  .meta({ id: 'HistoryEntry' });
export type HistoryEntryResponse = z.infer<typeof historyEntrySchema>;

export const historyPageSchema = pageSchema(historyEntrySchema, 'HistoryPage');

type ChildRow = {
  id: string;
  name: string;
  birthYear: number;
  schoolGrade: string;
  avatar: string;
  color: string;
  createdAt: Date;
};

export function toChildResponse(row: ChildRow): ChildResponse {
  return {
    id: row.id,
    name: row.name,
    birthYear: row.birthYear,
    grade: row.schoolGrade,
    avatar: row.avatar,
    color: row.color,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toFamilyResponse(row: {
  id: string;
  name: string;
  timezone: string;
  guardians: { id: string; displayName: string; email: string }[];
  children: ChildRow[];
}): FamilyResponse {
  return {
    id: row.id,
    name: row.name,
    timezone: row.timezone,
    guardians: row.guardians.map((g) => ({
      id: g.id,
      name: g.displayName,
      email: g.email,
    })),
    children: row.children.map(toChildResponse),
  };
}

export function toHistoryEntryResponse(row: {
  id: string;
  action: string;
  summary: string;
  createdAt: Date;
  guardian: { displayName: string } | null;
}): HistoryEntryResponse {
  return {
    id: row.id,
    guardianName: row.guardian?.displayName ?? null,
    action: row.action,
    summary: row.summary,
    createdAt: row.createdAt.toISOString(),
  };
}
