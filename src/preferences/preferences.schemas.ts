import { z } from 'zod';
import { atLeastOneField } from '../common/http/schemas.js';

/** Mesmos valores dos enums do Prisma e de `Preferences` em @app/domain (A01–A05). */
export const themeSchema = z.enum(['light', 'dark']);
export const contrastSchema = z.enum(['standard', 'high']);
export const readingFontSchema = z.enum([
  'standard',
  'atkinson',
  'lexend',
  'opendyslexic',
]);
export const complexitySchema = z.enum(['simple', 'standard']);

const preferencesFields = z.object({
  /** Escala da fonte: 1 (pequena) a 4 (muito grande); 2 é o padrão. */
  fontLevel: z.number().int().min(1).max(4),
  theme: themeSchema,
  contrast: contrastSchema,
  readingFont: readingFontSchema,
  /** Espaçamento extra na leitura (o que a evidência mostra que ajuda). */
  extraSpacing: z.boolean(),
  /** `simple`: um passo por vez, menos elementos na tela. */
  complexity: complexitySchema,
  /** Desliga as animações. */
  reducedMotion: z.boolean(),
  sounds: z.boolean(),
});

export const updatePreferencesSchema = atLeastOneField(preferencesFields).meta({
  id: 'UpdatePreferences',
});
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

/** Valores usados quando a pessoa ainda não tem linha (iguais a DEFAULT_PREFERENCES em @app/domain). */
export const defaultPreferences = {
  fontLevel: 2,
  theme: 'light',
  contrast: 'standard',
  readingFont: 'standard',
  extraSpacing: false,
  complexity: 'standard',
  reducedMotion: false,
  sounds: true,
} as const satisfies z.infer<typeof preferencesFields>;

export { preferencesFields };
