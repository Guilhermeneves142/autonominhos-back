import { z } from 'zod';
import { atLeastOneField } from '../common/http/schemas.js';

/** Same values as the Prisma enums and `Preferences` in @app/domain (A01–A05). */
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
  /** Font scale: 1 (small) to 4 (very large); 2 is the default. */
  fontLevel: z.number().int().min(1).max(4),
  theme: themeSchema,
  contrast: contrastSchema,
  readingFont: readingFontSchema,
  /** Extra reading spacing (what the evidence shows helps). */
  extraSpacing: z.boolean(),
  /** `simple`: one step at a time, fewer elements on the screen. */
  complexity: complexitySchema,
  /** Turns animations off. */
  reducedMotion: z.boolean(),
  sounds: z.boolean(),
});

export const updatePreferencesSchema = atLeastOneField(preferencesFields).meta({
  id: 'UpdatePreferences',
});
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

/** Values used when a person has no row yet (same as DEFAULT_PREFERENCES in @app/domain). */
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
