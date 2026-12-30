/**
 * Níveis de domínio de uma habilidade (R9). XP = tarefas concluídas ligadas a ela:
 * só cresce, porque trocar pontos não mexe em tarefas (ADR-0010).
 *
 * CÓPIA de MASTERY_LEVELS em `packages/domain/src/rules.ts` do autonominhos-front.
 * Mudou lá, muda aqui: o teste `mastery.spec.ts` fixa os limiares.
 */
export const MASTERY_LEVELS = [
  { min: 0, label: 'Descobrindo' },
  { min: 5, label: 'Praticando' },
  { min: 15, label: 'Consigo sozinho' },
  { min: 30, label: 'Ensino os outros' },
] as const;

/** Índice de "Consigo sozinho": a partir daqui sugerimos mais autonomia (R10). */
export const SELF_RELIANT = 2;
/** Índice de "Ensino os outros", o último nível. */
export const TEACHES_OTHERS = 3;

export function masteryLevel(xp: number): number {
  return MASTERY_LEVELS.findLastIndex((level) => xp >= level.min);
}
