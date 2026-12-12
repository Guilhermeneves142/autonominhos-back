import { z } from 'zod';

/** Zod's default messages in pt-BR (configureApp calls it once). */
export function useZodPortuguese(): void {
  z.config(z.locales.ptBR());
}
