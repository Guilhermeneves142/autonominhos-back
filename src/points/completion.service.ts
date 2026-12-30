import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { actorOf } from '../common/auth/scope.js';
import { lockChild, type Tx } from '../common/db/tx.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { LedgerService } from './ledger.service.js';
import { MASTERY_LEVELS, masteryLevel, SELF_RELIANT } from './mastery.js';

export interface CompletedOccurrence {
  id: string;
  familyId: string;
  childId: string;
  childName: string;
  points: number;
  skill: { id: string; name: string };
}

/**
 * O que acontece quando uma ocorrência chega em `completed`, venha da criança (`auto`)
 * ou da aprovação do responsável: credita os pontos (R4) e avisa se a habilidade
 * subiu de nível (evento `SkillLevelReached`, R9 e R10).
 */
@Injectable()
export class CompletionService {
  constructor(
    private readonly ledger: LedgerService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Chame no mesmo `tx`, DEPOIS de gravar a ocorrência como concluída. */
  async complete(
    tx: Tx,
    user: AuthUser,
    occurrence: CompletedOccurrence,
  ): Promise<void> {
    const { familyId, childId, childName, skill } = occurrence;
    // Uma conclusão por vez para cada criança: a contagem de XP não pula um limiar.
    await lockChild(tx, familyId, childId);
    await this.ledger.credit(tx, {
      familyId,
      childId,
      amount: occurrence.points,
      reason: 'task',
      refId: occurrence.id,
      ...actorOf(user),
    });

    const xp = await tx.taskOccurrence.count({
      where: {
        familyId,
        childId,
        status: 'completed',
        template: { skillId: skill.id },
      },
    });
    const level = masteryLevel(xp);
    if (level === masteryLevel(xp - 1)) return;
    const { label } = MASTERY_LEVELS[level];
    await this.notifications.notify(tx, {
      familyId,
      childId,
      kind: 'achievement',
      title: `${childName} subiu de nível`,
      body:
        `${skill.name}: agora é "${label}".` +
        (level === SELF_RELIANT
          ? ' Que tal mudar essas tarefas para "Confio em você"?'
          : ''),
      // Cada nível é avisado uma vez só, mesmo que a tarefa mude de habilidade depois.
      dedupeKey: `level:${childId}:${skill.id}:${level}`,
    });
  }
}
