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

/** Habilidade padrão criada pela migration ("Ajudar em casa"). */
const SKILL_CASA = '00000000-0000-7000-8000-000000000004';
/** Quarta, 09/12/2026, 12:00 em São Paulo. */
const WEDNESDAY_NOON = '2026-12-09T15:00:00Z';
const THURSDAY_NOON = '2026-12-10T15:00:00Z';

function taskBody(childIds: string[], extra: Record<string, unknown> = {}) {
  return {
    title: 'Arrumar a cama',
    icon: 'BedDouble',
    category: 'casa',
    steps: [{ label: 'Esticar o lençol' }, { label: 'Dobrar a coberta' }],
    weekdays: [1, 2, 3, 4, 5],
    period: 'manha',
    time: '07:10',
    estimatedMinutes: 5,
    confirmationLevel: 'auto',
    points: 10,
    skillId: SKILL_CASA,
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
      .post('/tarefas')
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
      .get(`/criancas/${childId}/agenda`)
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
        .post('/tarefas')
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
        .post('/tarefas')
        .set(as(a))
        .send(taskBody([lia], { time: '7h' }))
        .expect(400);
      await http()
        .post('/tarefas')
        .set(as(a))
        .send(taskBody([lia], { weekdays: [] }))
        .expect(400);
      const otherFamilyChild = await createChild(app, b);
      const res = await http()
        .post('/tarefas')
        .set(as(a))
        .send(taskBody([otherFamilyChild]))
        .expect(422);
      expect(res.body.code).toBe('REFERENCIA_INVALIDA');
      const skill = await http()
        .post('/tarefas')
        .set(as(a))
        .send(
          taskBody([lia], { skillId: '00000000-0000-7000-8000-0000000000ff' }),
        )
        .expect(422);
      expect(skill.body.code).toBe('REFERENCIA_INVALIDA');
    });

    it('lista com filtro por criança', async () => {
      const onlyTheo = await createTask({ title: 'Lição de casa' }, [theo]);
      const res = await http()
        .get(`/tarefas?childId=${lia}`)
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
        status: 'agendada',
        childId: lia,
        task: { title: 'Arrumar a cama', period: 'manha', points: 10 },
      });
    });

    it('a semana só tem os dias do modelo', async () => {
      const taskId = await createTask({ weekdays: [3, 5] });
      const res = await http()
        .get(`/criancas/${lia}/agenda?from=2026-12-07&to=2026-12-13`)
        .set(as(a))
        .expect(200);
      const dates = res.body.items
        .filter((o: { templateId: string }) => o.templateId === taskId)
        .map((o: { date: string }) => o.date);
      // Quarta (09) e sexta (11); segunda e terça não, porque o modelo nasceu na quarta.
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
        .post(`/ocorrencias/${id}/iniciar`)
        .set(as(a))
        .expect(200);
      expect(started.body).toMatchObject({
        status: 'em_andamento',
        startedAt: expect.any(String),
      });
      await http().post(`/ocorrencias/${id}/iniciar`).set(as(a)).expect(200); // duplo toque

      const done = await http()
        .post(`/ocorrencias/${id}/terminar`)
        .set(as(a))
        .send({})
        .expect(200);
      expect(done.body).toMatchObject({
        status: 'concluida',
        completedAt: expect.any(String),
      });
      await http()
        .post(`/ocorrencias/${id}/terminar`)
        .set(as(a))
        .send({})
        .expect(200); // de novo

      expect(await balance(lia)).toBe(before + 15);
    });

    it('foto: terminar envia para a fila e não credita', async () => {
      const taskId = await createTask({
        confirmationLevel: 'foto',
        title: 'Regar as plantas',
      });
      const { id } = await todayOccurrence(lia, taskId);
      const before = await balance(lia);
      await http().post(`/ocorrencias/${id}/iniciar`).set(as(a)).expect(200);
      const res = await http()
        .post(`/ocorrencias/${id}/terminar`)
        .set(as(a))
        .send({ evidencePath: 'fotos/plantas.jpg' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'enviada',
        evidencePath: 'fotos/plantas.jpg',
        submittedAt: expect.any(String),
      });
      expect(await balance(lia)).toBe(before);
    });

    it('transição inválida = 409 com mensagem gentil', async () => {
      const taskId = await createTask({ title: 'Ler um livrinho' });
      const { id } = await todayOccurrence(lia, taskId);
      const res = await http()
        .post(`/ocorrencias/${id}/terminar`)
        .set(as(a))
        .send({})
        .expect(409);
      expect(res.body).toMatchObject({
        code: 'TRANSICAO_INVALIDA',
        message: 'Essa tarefa ainda não começou.',
      });
    });

    it('pausar, retomar e marcar etapas', async () => {
      const taskId = await createTask({ title: 'Arrumar a mochila' });
      const occurrence = await todayOccurrence(lia, taskId);
      const [s1] = occurrence.task.steps;
      await http()
        .post(`/ocorrencias/${occurrence.id}/iniciar`)
        .set(as(a))
        .expect(200);
      const patched = await http()
        .patch(`/ocorrencias/${occurrence.id}`)
        .set(as(a))
        .send({ completedSteps: [s1.id] })
        .expect(200);
      expect(patched.body.completedSteps).toEqual([s1.id]);
      await http()
        .patch(`/ocorrencias/${occurrence.id}`)
        .set(as(a))
        .send({ completedSteps: ['nada'] })
        .expect(422);
      await http()
        .post(`/ocorrencias/${occurrence.id}/pausar`)
        .set(as(a))
        .expect(200);
      const resumed = await http()
        .post(`/ocorrencias/${occurrence.id}/retomar`)
        .set(as(a))
        .expect(200);
      expect(resumed.body.status).toBe('em_andamento');
    });

    it('quando o dia acaba, o que não começou vira nao_realizada (sem pontos) e não dá para iniciar', async () => {
      const taskId = await createTask({ title: 'Guardar os brinquedos' });
      const { id } = await todayOccurrence(lia, taskId);
      clock.set(THURSDAY_NOON);
      const res = await http()
        .get(`/criancas/${lia}/agenda?from=2026-12-09&to=2026-12-10`)
        .set(as(a))
        .expect(200);
      const yesterday = res.body.items.find((o: { id: string }) => o.id === id);
      expect(yesterday.status).toBe('nao_realizada');
      expect(res.body.today).toBe('2026-12-10');
      await http().post(`/ocorrencias/${id}/iniciar`).set(as(a)).expect(409);
    });

    it('não dá para iniciar a tarefa de amanhã (422 FORA_DO_DIA)', async () => {
      const taskId = await createTask({ title: 'Colocar a roupa no cesto' });
      const res = await http()
        .get(`/criancas/${lia}/agenda?from=2026-12-10`)
        .set(as(a))
        .expect(200);
      const tomorrow = res.body.items.find(
        (o: { templateId: string }) => o.templateId === taskId,
      );
      const started = await http()
        .post(`/ocorrencias/${tomorrow.id}/iniciar`)
        .set(as(a))
        .expect(422);
      expect(started.body.code).toBe('FORA_DO_DIA');
    });

    it('intervalo maior que 31 dias = 400', async () => {
      await http()
        .get(`/criancas/${lia}/agenda?from=2026-12-01&to=2027-01-15`)
        .set(as(a))
        .expect(400);
    });
  });

  describe('Eu escolho (R6)', () => {
    it('só uma opção do bloco sai de "agendada" por dia', async () => {
      const group = await http()
        .post('/blocos-de-escolha')
        .set(as(a))
        .send({ title: 'Escolha sua atividade' })
        .expect(201);
      const read = await createTask({
        title: 'Ler',
        choiceGroupId: group.body.id,
        period: 'tarde',
        time: '16:00',
      });
      const puzzle = await createTask({
        title: 'Quebra-cabeça',
        choiceGroupId: group.body.id,
        period: 'tarde',
        time: '16:00',
      });
      const groups = await http()
        .get('/blocos-de-escolha')
        .set(as(a))
        .expect(200);
      expect(groups.body.items[0].templateIds).toEqual([read, puzzle]);

      const first = await todayOccurrence(lia, read);
      const second = await todayOccurrence(lia, puzzle);
      await http()
        .post(`/ocorrencias/${first.id}/iniciar`)
        .set(as(a))
        .expect(200);
      const res = await http()
        .post(`/ocorrencias/${second.id}/iniciar`)
        .set(as(a))
        .expect(422);
      expect(res.body.code).toBe('ESCOLHA_JA_FEITA');
    });
  });

  describe('alterar e arquivar o modelo', () => {
    it('mudar os dias refaz as ocorrências não começadas de hoje em diante', async () => {
      const taskId = await createTask({ title: 'Alimentar o pet' });
      expect(await todayOccurrence(lia, taskId)).toBeDefined();
      await http()
        .patch(`/tarefas/${taskId}`)
        .set(as(a))
        .send({ weekdays: [1] })
        .expect(200);
      expect(await todayOccurrence(lia, taskId)).toBeUndefined();
    });

    it('arquivar tira da lista e da agenda, mas mantém o que já começou', async () => {
      const taskId = await createTask({ title: 'Lavar a louça' });
      const started = await todayOccurrence(lia, taskId);
      await http()
        .post(`/ocorrencias/${started.id}/iniciar`)
        .set(as(a))
        .expect(200);
      await http().delete(`/tarefas/${taskId}`).set(as(a)).expect(204);
      await http().delete(`/tarefas/${taskId}`).set(as(a)).expect(204); // idempotente

      const active = await http().get('/tarefas').set(as(a)).expect(200);
      expect(active.body.items.map((t: { id: string }) => t.id)).not.toContain(
        taskId,
      );
      const archived = await http()
        .get('/tarefas?archived=true')
        .set(as(a))
        .expect(200);
      expect(archived.body.items.map((t: { id: string }) => t.id)).toContain(
        taskId,
      );
      expect((await todayOccurrence(lia, taskId)).status).toBe('em_andamento');
      await http()
        .patch(`/tarefas/${taskId}`)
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
        .post(`/ocorrencias/${occurrence.id}/iniciar`)
        .set(bearer(session.accessToken))
        .expect(200);
      await http()
        .post(`/ocorrencias/${occurrence.id}/terminar`)
        .set(bearer(session.accessToken))
        .send({})
        .expect(200);
      const entry = await app
        .get(PrismaService)
        .pointEntry.findUnique({ where: { refId: occurrence.id } });
      expect(entry).toMatchObject({
        amount: 5,
        actorKind: 'crianca',
        actorId: lia,
      });
    });

    it('a criança não vê nem mexe nas tarefas do irmão (404) nem no CRUD (403)', async () => {
      const taskId = await createTask({ title: 'Projeto do curso' }, [theo]);
      const theoOccurrence = await todayOccurrence(theo, taskId);
      const session = await childSession(app, a.familyId, lia);
      const asLia = bearer(session.accessToken);
      await http().get(`/criancas/${theo}/agenda`).set(asLia).expect(404);
      await http()
        .get(`/ocorrencias/${theoOccurrence.id}`)
        .set(asLia)
        .expect(404);
      await http()
        .post(`/ocorrencias/${theoOccurrence.id}/iniciar`)
        .set(asLia)
        .expect(404);
      await http().get('/tarefas').set(asLia).expect(403);
      await http()
        .post('/tarefas')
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

    it('a lista da outra família não mostra nada de A', async () => {
      const res = await http().get('/tarefas').set(as(b)).expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('ler, alterar e arquivar tarefa de outra família = 404', async () => {
      await http().get(`/tarefas/${taskId}`).set(as(b)).expect(404);
      await http()
        .patch(`/tarefas/${taskId}`)
        .set(as(b))
        .send({ title: 'Invasor' })
        .expect(404);
      await http().delete(`/tarefas/${taskId}`).set(as(b)).expect(404);
      const res = await http().get(`/tarefas/${taskId}`).set(as(a)).expect(200);
      expect(res.body).toMatchObject({
        title: 'Banho e pijama',
        archived: false,
      });
    });

    it('agenda e ocorrências de outra família = 404 e nada muda', async () => {
      await http().get(`/criancas/${lia}/agenda`).set(as(b)).expect(404);
      await http().get(`/ocorrencias/${occurrenceId}`).set(as(b)).expect(404);
      await http()
        .post(`/ocorrencias/${occurrenceId}/iniciar`)
        .set(as(b))
        .expect(404);
      await http()
        .patch(`/ocorrencias/${occurrenceId}`)
        .set(as(b))
        .send({ order: 1 })
        .expect(404);
      const res = await http()
        .get(`/ocorrencias/${occurrenceId}`)
        .set(as(a))
        .expect(200);
      expect(res.body.status).toBe('agendada');
    });

    it('bloco de escolha de outra família = 404 / 422', async () => {
      const group = await http()
        .post('/blocos-de-escolha')
        .set(as(a))
        .send({ title: 'Bloco de A' })
        .expect(201);
      await http()
        .patch(`/blocos-de-escolha/${group.body.id}`)
        .set(as(b))
        .send({ title: 'X' })
        .expect(404);
      await http()
        .delete(`/blocos-de-escolha/${group.body.id}`)
        .set(as(b))
        .expect(404);
      const childB = await createChild(app, b);
      await http()
        .post('/tarefas')
        .set(as(b))
        .send(taskBody([childB], { choiceGroupId: group.body.id }))
        .expect(422);
    });
  });
});
