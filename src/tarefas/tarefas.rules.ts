/**
 * Regras puras das tarefas (sem Nest, sem banco): fáceis de testar e de revisar.
 *
 * A tabela de transições é CÓPIA de `packages/domain/src/rules.ts` do autonominhos-front
 * (docs/05-dominio.md, "Máquina de estados da ocorrência"). Mudou lá, muda aqui:
 * o teste `tarefas.rules.spec.ts` fixa a tabela para a divergência aparecer.
 */
import type {
  ConfirmationLevel,
  TaskStatus,
} from '../generated/prisma/client.js';
import {
  eachDay,
  weekdayOf,
  type CivilDate,
} from '../common/time/civil-date.js';

export type TaskEvent =
  | 'iniciar'
  | 'pausar'
  | 'retomar'
  | 'terminar'
  | 'aprovar'
  | 'devolver'
  | 'tentar_novamente'
  | 'encerrar_dia';

export const TRANSITIONS: Record<
  TaskStatus,
  Partial<Record<TaskEvent, TaskStatus>>
> = {
  agendada: { iniciar: 'em_andamento', encerrar_dia: 'nao_realizada' },
  em_andamento: { pausar: 'pausada', terminar: 'enviada' },
  pausada: { retomar: 'em_andamento' },
  enviada: { aprovar: 'concluida', devolver: 'tentar_de_novo' },
  tentar_de_novo: { tentar_novamente: 'em_andamento' },
  concluida: {},
  nao_realizada: {},
};

/** Para onde o evento leva, a partir de qualquer estado que o aceite (usado na idempotência). */
function targetsOf(
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TaskStatus[] {
  const targets = new Set<TaskStatus>();
  for (const from of Object.keys(TRANSITIONS) as TaskStatus[]) {
    const to = nextStatus(from, event, confirmation);
    if (to) targets.add(to);
  }
  return [...targets];
}

/**
 * Próximo estado, ou null se a transição não existe.
 * "terminar" depende do nível de confirmação: auto → concluída direto; foto/responsável → enviada.
 */
export function nextStatus(
  from: TaskStatus,
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TaskStatus | null {
  if (
    from === 'em_andamento' &&
    event === 'terminar' &&
    confirmation === 'auto'
  )
    return 'concluida';
  return TRANSITIONS[from][event] ?? null;
}

export type TransitionDecision =
  | { kind: 'apply'; from: TaskStatus; to: TaskStatus }
  /** A ação já aconteceu (duplo toque, reenvio): responde 200 sem efeito. */
  | { kind: 'noop' }
  | { kind: 'invalid' };

/**
 * Decide o que fazer com uma ação (ADR-0019, idempotência):
 * - transição válida → aplica;
 * - o estado atual já é o destino da ação → nada a fazer (200);
 * - qualquer outra → inválida (409 TRANSICAO_INVALIDA).
 */
export function decideTransition(
  current: TaskStatus,
  event: TaskEvent,
  confirmation: ConfirmationLevel,
): TransitionDecision {
  const to = nextStatus(current, event, confirmation);
  if (to) return { kind: 'apply', from: current, to };
  if (targetsOf(event, confirmation).includes(current)) return { kind: 'noop' };
  return { kind: 'invalid' };
}

/** Mensagem gentil para transição inválida (o app mostra para a criança). */
export function invalidTransitionMessage(current: TaskStatus): string {
  const byStatus: Record<TaskStatus, string> = {
    agendada: 'Essa tarefa ainda não começou.',
    em_andamento: 'Essa tarefa já está acontecendo.',
    pausada: 'Essa tarefa está pausada. Que tal retomar?',
    enviada: 'Essa tarefa já foi enviada e está esperando um responsável.',
    tentar_de_novo: 'Essa tarefa voltou com um recado: dá para tentar de novo.',
    concluida: 'Essa tarefa já foi concluída. Muito bem!',
    nao_realizada: 'Esse dia já passou. Amanhã tem outra chance.',
  };
  return byStatus[current];
}

// ---------- Ocorrências sob demanda (ADR-0020) ----------

export interface PlannableTemplate {
  id: string;
  weekdays: number[];
  /** Dia (no fuso da família) em que o modelo foi criado: não gera ocorrência antes dele. */
  firstDay: CivilDate;
  childIds: string[];
}

export interface PlannedOccurrence {
  templateId: string;
  childId: string;
  date: CivilDate;
}

/** Máximo de dias numa consulta de agenda (evita gerar meses de linhas por engano). */
export const MAX_AGENDA_DAYS = 31;

/** Quais ocorrências deveriam existir no intervalo (o banco ignora as que já existem). */
export function planOccurrences(
  templates: PlannableTemplate[],
  from: CivilDate,
  to: CivilDate,
): PlannedOccurrence[] {
  const days = eachDay(from, to);
  const planned: PlannedOccurrence[] = [];
  for (const template of templates) {
    for (const date of days) {
      if (
        date < template.firstDay ||
        !template.weekdays.includes(weekdayOf(date))
      )
        continue;
      for (const childId of template.childIds)
        planned.push({ templateId: template.id, childId, date });
    }
  }
  return planned;
}

/** Intervalo padrão da agenda: só hoje. */
export function defaultRange(
  today: CivilDate,
  from?: CivilDate,
  to?: CivilDate,
): { from: CivilDate; to: CivilDate } {
  const start = from ?? today;
  return { from: start, to: to ?? (from ? start : today) };
}
