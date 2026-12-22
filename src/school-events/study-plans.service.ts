import { Injectable } from '@nestjs/common';
import type { GuardianUser } from '../auth/auth.types.js';
import { recordAudit } from '../common/audit/audit.js';
import { familyScope } from '../common/auth/scope.js';
import { lockChild, type Tx } from '../common/db/tx.js';
import { AppError } from '../common/errors/app-error.js';
import {
  addDays,
  eachDay,
  fromDbDate,
  toDbDate,
  weekdayOf,
  type CivilDate,
} from '../common/time/civil-date.js';
import { Clock } from '../common/time/clock.js';
import { familyToday } from '../common/time/family-today.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Habilidade padrão "Estudo", criada pela migration do modelo. */
const DEFAULT_STUDY_SKILL = '00000000-0000-7000-8000-000000000003';
/** Mesmo limite de título do módulo de tarefas. */
const MAX_TASK_TITLE = 80;

/**
 * Plano de estudo: uma tarefa comum, ligada à prova por `schoolEvent.studyTaskId`.
 * Vale de hoje até a véspera (ADR-0011). O módulo de tarefas não sabe do plano: quem o encerra,
 * arquivando a tarefa, é este service.
 */
@Injectable()
export class StudyPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** Repetir com o plano ativo não cria outro. */
  async create(user: GuardianUser, eventId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const where = { id: eventId, ...familyScope(user) };
      const found = await tx.schoolEvent.findFirst({
        where,
        select: { childId: true },
      });
      // A trava evita dois planos quando o botão é tocado duas vezes: por isso a segunda leitura.
      if (found) await lockChild(tx, user.familyId, found.childId);
      const event = await tx.schoolEvent.findFirst({
        where,
        select: {
          childId: true,
          kind: true,
          title: true,
          date: true,
          studyTask: { select: { archivedAt: true } },
        },
      });
      if (!event) throw AppError.notFound('Compromisso não encontrado.');
      if (event.studyTask && !event.studyTask.archivedAt) return;
      if (event.kind !== 'exam') {
        throw AppError.unprocessable(
          'BUSINESS_RULE',
          'O plano de estudo é só para provas.',
        );
      }
      const { today, now } = await familyToday(tx, this.clock, user.familyId);
      const examDay = fromDbDate(event.date);
      if (examDay <= today) {
        throw AppError.unprocessable(
          'BUSINESS_RULE',
          'O dia dessa prova já chegou. O plano ajuda nas próximas!',
        );
      }

      // O plano entra na mesma habilidade das outras tarefas de estudo da família.
      const sibling = await tx.taskTemplate.findFirst({
        where: { ...familyScope(user), category: 'study', archivedAt: null },
        select: { skillId: true },
        orderBy: { id: 'asc' },
      });
      const task = await tx.taskTemplate.create({
        data: {
          familyId: user.familyId,
          title: `Estudar: ${event.title}`.slice(0, MAX_TASK_TITLE),
          icon: 'Brain',
          category: 'study',
          steps: [
            { id: 's1', label: 'Ler o resumo da matéria' },
            { id: 's2', label: 'Fazer 5 exercícios' },
            { id: 's3', label: 'Explicar para alguém em voz alta' },
          ],
          weekdays: studyWeekdays(today, examDay),
          period: 'afternoon',
          time: '17:30',
          estimatedMinutes: 20,
          confirmationLevel: 'auto',
          points: 15,
          skillId: sibling?.skillId ?? DEFAULT_STUDY_SKILL,
          createdAt: now,
        },
        select: { id: true },
      });
      await tx.taskAssignment.create({
        data: {
          templateId: task.id,
          childId: event.childId,
          familyId: user.familyId,
        },
      });
      await tx.schoolEvent.update({
        where: { id: eventId },
        data: { studyTaskId: task.id },
      });
      await recordAudit(tx, {
        familyId: user.familyId,
        guardianId: user.id,
        action: 'school-event.plan-created',
        summary: `Criou um plano de estudo para "${event.title}"`,
      });
    });
  }

  /**
   * Arquiva a tarefa do plano e tira da agenda o que ainda não começou. O que já foi feito fica.
   * Devolve false se não havia plano ativo.
   */
  async end(
    tx: Tx,
    familyId: string,
    taskId: string | null,
    today: CivilDate,
  ): Promise<boolean> {
    if (!taskId) return false;
    const { count } = await tx.taskTemplate.updateMany({
      where: { id: taskId, familyId, archivedAt: null },
      data: { archivedAt: this.clock.now(), choiceGroupId: null },
    });
    if (count === 0) return false;
    await tx.taskOccurrence.deleteMany({
      where: {
        familyId,
        templateId: taskId,
        status: 'scheduled',
        date: { gte: toDbDate(today) },
      },
    });
    return true;
  }

  /** Não há agendador: os planos de provas que já chegaram terminam quando alguém olha (ADR-0020). */
  async endFinished(familyId: string, today: CivilDate): Promise<void> {
    const finished = await this.prisma.schoolEvent.findMany({
      where: {
        familyId,
        date: { lte: toDbDate(today) },
        studyTask: { archivedAt: null },
      },
      select: { studyTaskId: true },
    });
    if (finished.length === 0) return;
    await this.prisma.$transaction(async (tx) => {
      for (const { studyTaskId } of finished)
        await this.end(tx, familyId, studyTaskId, today);
    });
  }
}

/**
 * Dias da semana de hoje até a véspera. Com menos de uma semana, a tarefa já nasce sem o dia
 * da prova; com mais, são todos os dias e `endFinished` encerra.
 */
export function studyWeekdays(today: CivilDate, examDay: CivilDate): number[] {
  const days = eachDay(today, addDays(examDay, -1)).map(weekdayOf);
  return [...new Set(days)].sort((a, b) => a - b);
}
