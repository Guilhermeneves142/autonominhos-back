import { z } from 'zod';
import { instantSchema, uuidSchema } from '../common/http/schemas.js';
import { listSchema } from '../common/http/pagination.js';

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
  .meta({ id: 'Crianca' });
export type ChildResponse = z.infer<typeof childResponseSchema>;

export const childListSchema = listSchema(
  childResponseSchema,
  'ListaDeCriancas',
);

export const guardianSummarySchema = z
  .object({ id: uuidSchema, name: z.string(), email: z.email() })
  .meta({ id: 'ResponsavelResumo' });

export const familyResponseSchema = z
  .object({
    id: uuidSchema,
    name: z.string(),
    timezone: z.string(),
    guardians: z.array(guardianSummarySchema),
    children: z.array(childResponseSchema),
  })
  .meta({ id: 'Familia' });
export type FamilyResponse = z.infer<typeof familyResponseSchema>;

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
