import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FixedClock } from '../src/common/time/clock.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  bearer,
  childSession,
  createChild,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

/** Default skill created by the migration ("Ajudar em casa"). */
const SKILL_HOME = '00000000-0000-7000-8000-000000000004';
/** Wednesday, 09/12/2026, 12:00 in São Paulo. */
const WEDNESDAY_NOON = '2026-12-09T15:00:00Z';
const THURSDAY_NOON = '2026-12-10T15:00:00Z';

function taskBody(childIds: string[], extra: Record<string, unknown> = {}) {
  return {
    title: 'Arrumar a cama',
    icon: 'BedDouble',
    category: 'home',
    steps: [{ label: 'Esticar o lençol' }, { label: 'Dobrar a coberta' }],
    weekdays: [1, 2, 3, 4, 5],
    period: 'morning',
    time: '07:10',
    estimatedMinutes: 5,
    confirmationLevel: 'auto',
    points: 10,
    skillId: SKILL_HOME,
    childIds,
    ...extra,
  };
}

describe('Tarefas e ocorrências (e2e)', () => {
  const clock = new FixedClock(WEDNESDAY_NOON);
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let lia: string;
  let theo: string;

  const http = () => request(app.getHttpServer());
  const as = (family: TestFamily) => bearer(family.accessToken);

  async function createTask(
    extra: Record<string, unknown> = {},
    childIds = [lia],
  ): Promise<string> {
    const res = await http()
      .post('/tasks')
      .set(as(a))
      .send(taskBody(childIds, extra))
      .expect(201);
    return res.body.id;
  }

  async function todayOccurrence(
    childId: string,
    templateId: string,
    token = a.accessToken,
  ) {
    const res = await http()
      .get(`/children/${childId}/agenda`)
      .set(bearer(token))
      .expect(200);
    return res.body.items.find(
      (o: { templateId: string }) => o.templateId === templateId,
    );
  }

  async function balance(childId: string): Promise<number> {
    const sum = await app
      .get(PrismaService)
      .pointEntry.aggregate({ where: { childId }, _sum: { amount: true } });
    return sum._sum.amount ?? 0;
  }

  beforeAll(async () => {
    app = await createTestApp({ clock });
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    lia = await createChild(app, a, { name: 'Lia' });
    theo = await createChild(app, a, { name: 'Theo' });
  });
  beforeEach(() => clock.set(WEDNESDAY_NOON));
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  describe('modelos', () => {
    it('cria e devolve no formato do @app/domain', async () => {
      const res = await http()
        .post('/tasks')
        .set(as(a))
        .send(taskBody([lia, theo]))
        .expect(201);
      expect(res.body).toMatchObject({
        title: 'Arrumar a cama',
        weekdays: [1, 2, 3, 4, 5],
        childIds: [lia, theo],
        choiceGroupId: null,
        archived: false,
        steps: [
          { id: expect.any(String), label: 'Esticar o lençol' },
          { id: expect.any(String), label: 'Dobrar a coberta' },
        ],
      });
    });

    it('valida o corpo (400) e as referências (422)', async () => {
      await http()
        .post('/tasks')
        .set(as(a))
        .send(taskBody([lia], { time: '7h' }))
        .expect(400);
      await http()
        .post('/tasks')
        .set(as(a))
        .send(taskBody([lia], { weekdays: [] }))
        .expect(400);
      const otherFamilyChild = await createChild(app, b);
      const res = await http()
        .post('/tasks')
        .set(as(a))
        .send(taskBody([otherFamilyChild]))
        .expect(422);
      expect(res.body.code).toBe('INVALID_REFERENCE');
      const skill = await http()
        .post('/tasks')
        .set(as(a))
        .send(
          taskBody([lia], { skillId: '00000000-0000-7000-8000-0000000000ff' }),
        )
        .expect(422);
      expect(skill.body.code).toBe('INVALID_REFERENCE');
    });

    it('lista com filtro por criança', async () => {
      const onlyTheo = await createTask({ title: 'Lição de casa' }, [theo]);
      const res = await http()
        .get(`/tasks?childId=${lia}`)
        .set(as(a))
        .expect(200);
      expect(res.body.items.map((t: { id: string }) => t.id)).not.toContain(
        onlyTheo,
      );
    });
  });

  describe('ocorrências e máquina de estados', () => {
    it('a agenda de hoje traz a ocorrência com o resumo da tarefa', async () => {
      const taskId = await createTask();
      const occurrence = await todayOccurrence(lia, taskId);
      expect(occurrence).toMatchObject({
        date: '2026-12-09',
        status: 'scheduled',
        childId: lia,
        task: { title: 'Arrumar a cama', period: 'morning', points: 10 },
      });
    });

    it('a semana só tem os dias do modelo', async () => {
      const taskId = await createTask({ weekdays: [3, 5] });
      const res = await http()
        .get(`/children/${lia}/agenda?from=2026-12-07&to=2026-12-13`)
        .set(as(a))
        .expect(200);
      const dates = res.body.items
        .filter((o: { templateId: string }) => o.templateId === taskId)
        .map((o: { date: string }) => o.date);
      // quarta (09) e sexta (11); não segunda nem terça, porque o modelo nasceu na quarta.
      expect(dates).toEqual(['2026-12-09', '2026-12-11']);
    });

    it('auto: iniciar → terminar conclui e credita uma vez só, mesmo repetindo', async () => {
      const taskId = await createTask({
        points: 15,
        title: 'Escovar os dentes',
      });
      const { id } = await todayOccurrence(lia, taskId);
      const before = await balance(lia);

      const started = await http()
        .post(`/occurrences/${id}/start`)
        .set(as(a))
        .expect(200);
      expect(started.body).toMatchObject({
        status: 'in_progress',
        startedAt: expect.any(String),
      });
      await http().post(`/occurrences/${id}/start`).set(as(a)).expect(200); // double tap

      const done = await http()
        .post(`/occurrences/${id}/finish`)
        .set(as(a))
        .send({})
        .expect(200);
      expect(done.body).toMatchObject({
        status: 'completed',
        completedAt: expect.any(String),
      });
      await http()
        .post(`/occurrences/${id}/finish`)
        .set(as(a))
        .send({})
        .expect(200); // again

      expect(await balance(lia)).toBe(before + 15);
    });

    it('foto: terminar envia para a fila e não credita', async () => {
      const taskId = await createTask({
        confirmationLevel: 'photo',
        title: 'Regar as plantas',
      });
      const { id } = await todayOccurrence(lia, taskId);
      const before = await balance(lia);
      await http().post(`/occurrences/${id}/start`).set(as(a)).expect(200);
      const res = await http()
        .post(`/occurrences/${id}/finish`)
        .set(as(a))
        .send({ evidencePath: 'fotos/plantas.jpg' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'submitted',
        evidencePath: 'fotos/plantas.jpg',
        submittedAt: expect.any(String),
      });
      expect(await balance(lia)).toBe(before);
      const notices = await http().get('/notifications').set(as(a)).expect(200);
      expect(notices.body.items).toContainEqual(
        expect.objectContaining({ kind: 'submitted', refId: id }),
      );
    });

    it('transição inválida = 409 com mensagem gentil', async () => {
      const taskId = await createTask({ title: 'Ler um livrinho' });
      const { id } = await todayOccurrence(lia, taskId);
      const res = await http()
        .post(`/occurrences/${id}/finish`)
        .set(as(a))
        .send({})
        .expect(409);
      expect(res.body).toMatchObject({
        code: 'INVALID_TRANSITION',
        message: 'Essa tarefa ainda não começou.',
      });
    });

    it('pausar, retomar e marcar etapas', async () => {
      const taskId = await createTask({ title: 'Arrumar a mochila' });
      const occurrence = await todayOccurrence(lia, taskId);
      const [s1] = occurrence.task.steps;
      await http()
        .post(`/occurrences/${occurrence.id}/start`)
        .set(as(a))
        .expect(200);
      const patched = await http()
        .patch(`/occurrences/${occurrence.id}`)
        .set(as(a))
        .send({ completedSteps: [s1.id] })
        .expect(200);
      expect(patched.body.completedSteps).toEqual([s1.id]);
      await http()
        .patch(`/occurrences/${occurrence.id}`)
        .set(as(a))
        .send({ completedSteps: ['nada'] })
        .expect(422);
      await http()
        .post(`/occurrences/${occurrence.id}/pause`)
        .set(as(a))
        .expect(200);
      const resumed = await http()
        .post(`/occurrences/${occurrence.id}/resume`)
        .set(as(a))
        .expect(200);
      expect(resumed.body.status).toBe('in_progress');
    });

    it('quando o dia acaba, o que não começou vira missed (sem pontos) e não dá para iniciar', async () => {
      const taskId = await createTask({ title: 'Guardar os brinquedos' });
      const { id } = await todayOccurrence(lia, taskId);
      clock.set(THURSDAY_NOON);
      const res = await http()
        .get(`/children/${lia}/agenda?from=2026-12-09&to=2026-12-10`)
        .set(as(a))
        .expect(200);
      const yesterday = res.body.items.find((o: { id: string }) => o.id === id);
      expect(yesterday.status).toBe('missed');
      expect(res.body.today).toBe('2026-12-10');
      await http().post(`/occurrences/${id}/start`).set(as(a)).expect(409);
    });

    it('tarefa de amanhã não pode ser iniciada (422 NOT_TODAY)', async () => {
      const taskId = await createTask({ title: 'Colocar a roupa no cesto' });
      const res = await http()
        .get(`/children/${lia}/agenda?from=2026-12-10`)
        .set(as(a))
        .expect(200);
      const tomorrow = res.body.items.find(
        (o: { templateId: string }) => o.templateId === taskId,
      );
      const started = await http()
        .post(`/occurrences/${tomorrow.id}/start`)
        .set(as(a))
        .expect(422);
      expect(started.body.code).toBe('NOT_TODAY');
    });

    it('intervalo maior que 31 dias = 400', async () => {
      await http()
        .get(`/children/${lia}/agenda?from=2026-12-01&to=2027-01-15`)
        .set(as(a))
        .expect(400);
    });
  });

  describe('Eu escolho (R6)', () => {
    it('só uma opção do bloco sai de "scheduled" por dia', async () => {
      const group = await http()
        .post('/choice-groups')
        .set(as(a))
        .send({ title: 'Escolha sua atividade' })
        .expect(201);
      const read = await createTask({
        title: 'Ler',
        choiceGroupId: group.body.id,
        period: 'afternoon',
        time: '16:00',
      });
      const puzzle = await createTask({
        title: 'Quebra-cabeça',
        choiceGroupId: group.body.id,
        period: 'afternoon',
        time: '16:00',
      });
      const groups = await http().get('/choice-groups').set(as(a)).expect(200);
      // A ordem não faz parte do contrato (ids criados no mesmo milissegundo empatam).
      expect(
        [...groups.body.items[0].templateIds].sort((x, y) =>
          x.localeCompare(y),
        ),
      ).toEqual([read, puzzle].sort((x, y) => x.localeCompare(y)));

      const first = await todayOccurrence(lia, read);
      const second = await todayOccurrence(lia, puzzle);
      await http()
        .post(`/occurrences/${first.id}/start`)
        .set(as(a))
        .expect(200);
      const res = await http()
        .post(`/occurrences/${second.id}/start`)
        .set(as(a))
        .expect(422);
      expect(res.body.code).toBe('CHOICE_ALREADY_MADE');
    });
  });

  describe('alterar e arquivar o modelo', () => {
    it('mudar os dias refaz as ocorrências não começadas de hoje em diante', async () => {
      const taskId = await createTask({ title: 'Alimentar o pet' });
      expect(await todayOccurrence(lia, taskId)).toBeDefined();
      await http()
        .patch(`/tasks/${taskId}`)
        .set(as(a))
        .send({ weekdays: [1] })
        .expect(200);
      expect(await todayOccurrence(lia, taskId)).toBeUndefined();
    });

    it('arquivar tira da lista e da agenda, mas mantém o que já começou', async () => {
      const taskId = await createTask({ title: 'Lavar a louça' });
      const started = await todayOccurrence(lia, taskId);
      await http()
        .post(`/occurrences/${started.id}/start`)
        .set(as(a))
        .expect(200);
      await http().delete(`/tasks/${taskId}`).set(as(a)).expect(204);
      await http().delete(`/tasks/${taskId}`).set(as(a)).expect(204); // idempotent

      const active = await http().get('/tasks').set(as(a)).expect(200);
      expect(active.body.items.map((t: { id: string }) => t.id)).not.toContain(
        taskId,
      );
      const archived = await http()
        .get('/tasks?archived=true')
        .set(as(a))
        .expect(200);
      expect(archived.body.items.map((t: { id: string }) => t.id)).toContain(
        taskId,
      );
      expect((await todayOccurrence(lia, taskId)).status).toBe('in_progress');
      await http()
        .patch(`/tasks/${taskId}`)
        .set(as(a))
        .send({ title: 'X' })
        .expect(409);
    });
  });

  describe('aparelho da criança', () => {
    it('a criança vê a própria agenda e faz a tarefa', async () => {
      const taskId = await createTask({
        title: 'Tomar café da manhã',
        points: 5,
      });
      const session = await childSession(app, a.familyId, lia);
      const occurrence = await todayOccurrence(
        lia,
        taskId,
        session.accessToken,
      );
      await http()
        .post(`/occurrences/${occurrence.id}/start`)
        .set(bearer(session.accessToken))
        .expect(200);
      await http()
        .post(`/occurrences/${occurrence.id}/finish`)
        .set(bearer(session.accessToken))
        .send({})
        .expect(200);
      const entry = await app
        .get(PrismaService)
        .pointEntry.findUnique({ where: { refId: occurrence.id } });
      expect(entry).toMatchObject({
        amount: 5,
        actorKind: 'child',
        actorId: lia,
      });
    });

    it('a criança não vê nem mexe nas tarefas de um irmão (404) nem no CRUD (403)', async () => {
      const taskId = await createTask({ title: 'Projeto do curso' }, [theo]);
      const theoOccurrence = await todayOccurrence(theo, taskId);
      const session = await childSession(app, a.familyId, lia);
      const asLia = bearer(session.accessToken);
      await http().get(`/children/${theo}/agenda`).set(asLia).expect(404);
      await http()
        .get(`/occurrences/${theoOccurrence.id}`)
        .set(asLia)
        .expect(404);
      await http()
        .post(`/occurrences/${theoOccurrence.id}/start`)
        .set(asLia)
        .expect(404);
      await http().get('/tasks').set(asLia).expect(403);
      await http()
        .post('/tasks')
        .set(asLia)
        .send(taskBody([lia]))
        .expect(403);
    });
  });

  describe('isolamento entre famílias', () => {
    let taskId: string;
    let occurrenceId: string;

    beforeAll(async () => {
      clock.set(WEDNESDAY_NOON);
      taskId = await createTask({ title: 'Banho e pijama' });
      occurrenceId = (await todayOccurrence(lia, taskId)).id;
    });

    it('a lista da outra família não mostra nada da A', async () => {
      const res = await http().get('/tasks').set(as(b)).expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('ler, alterar e arquivar tarefa de outra família = 404', async () => {
      await http().get(`/tasks/${taskId}`).set(as(b)).expect(404);
      await http()
        .patch(`/tasks/${taskId}`)
        .set(as(b))
        .send({ title: 'Intruder' })
        .expect(404);
      await http().delete(`/tasks/${taskId}`).set(as(b)).expect(404);
      const res = await http().get(`/tasks/${taskId}`).set(as(a)).expect(200);
      expect(res.body).toMatchObject({
        title: 'Banho e pijama',
        archived: false,
      });
    });

    it('agenda e ocorrências de outra família = 404 e nada muda', async () => {
      await http().get(`/children/${lia}/agenda`).set(as(b)).expect(404);
      await http().get(`/occurrences/${occurrenceId}`).set(as(b)).expect(404);
      await http()
        .post(`/occurrences/${occurrenceId}/start`)
        .set(as(b))
        .expect(404);
      await http()
        .patch(`/occurrences/${occurrenceId}`)
        .set(as(b))
        .send({ order: 1 })
        .expect(404);
      const res = await http()
        .get(`/occurrences/${occurrenceId}`)
        .set(as(a))
        .expect(200);
      expect(res.body.status).toBe('scheduled');
    });

    it('bloco de escolha de outra família = 404 / 422', async () => {
      const group = await http()
        .post('/choice-groups')
        .set(as(a))
        .send({ title: 'Bloco de A' })
        .expect(201);
      await http()
        .patch(`/choice-groups/${group.body.id}`)
        .set(as(b))
        .send({ title: 'X' })
        .expect(404);
      await http()
        .delete(`/choice-groups/${group.body.id}`)
        .set(as(b))
        .expect(404);
      const childB = await createChild(app, b);
      await http()
        .post('/tasks')
        .set(as(b))
        .send(taskBody([childB], { choiceGroupId: group.body.id }))
        .expect(422);
    });
  });
});
