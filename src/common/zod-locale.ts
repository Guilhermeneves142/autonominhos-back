import { z } from 'zod';

/** Mensagens padrão do Zod em pt-BR (configureApp chama uma vez). */
export function useZodPortuguese(): void {
  z.config(z.locales.ptBR());
}
