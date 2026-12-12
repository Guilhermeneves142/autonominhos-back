import { z } from 'zod';
import { preferencesFields } from './preferences.schemas.js';

/** Campos do banco que a resposta usa: o service seleciona exatamente isto. */
export const preferencesSelect = {
  fontLevel: true,
  theme: true,
  contrast: true,
  readingFont: true,
  extraSpacing: true,
  complexity: true,
  reducedMotion: true,
  sounds: true,
} as const;

export const preferencesResponseSchema = preferencesFields.meta({
  id: 'Preferences',
});
export type PreferencesResponse = z.infer<typeof preferencesResponseSchema>;

export function toPreferencesResponse(
  row: PreferencesResponse,
): PreferencesResponse {
  return {
    fontLevel: row.fontLevel,
    theme: row.theme,
    contrast: row.contrast,
    readingFont: row.readingFont,
    extraSpacing: row.extraSpacing,
    complexity: row.complexity,
    reducedMotion: row.reducedMotion,
    sounds: row.sounds,
  };
}
