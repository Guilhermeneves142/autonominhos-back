import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FixedClock } from '../src/common/time/clock.js';
import {
  bearer,
  childSession,
  createChild,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

const SKILL_HOME = '00000000-0000-7000-8000-000000000004';
/** Quarta, 09/12/2026, 12h em São Paulo. */
const WEDNESDAY_NOON = '2026-12-09T15:00:00Z';

/** Frente 3: fila de confirmação, ajuda, pontos, loja, painel da semana e progresso. */
describe('Aprovações e recompensas (e2e)', () => {
  const clock = new FixedClock(WEDNESDAY_NOON);
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;

  const http = () => request(app.getHttpServer());
  const get = (path: string, token = a.accessToken) =>
    http().get(path).set(bearer(token));
  const post = (
    path: string,
    body: object = {},
    token = a.accessToken,
    key?: string,
  ) => {
    const req = http().post(path).set(bearer(token));
    return (key ? req.set('Idempotency-Key', key) : req).send(body);
  };

  /** Uma criança só para o teste: saldo e XP começam do zero. */
  const newChild = (name = 'Lia', family = a) =>
    createChild(app, family, { name });

  async function newOccurrence(
    childId: string,
    extra: Record<string, unknown> = {},
  ): Promise<string> {
    const task = await post('/tasks', {
      title: 'Arrumar a cama',
      icon: 'BedDouble',
      category: 'home',
      weekdays: [3],
      period: 'morning',
      time: '07:10',
      estimatedMinutes: 5,
      confirmationLevel: 'guardian',
      points: 10,
      skillId: SKILL_HOME,
      childIds: [childId],
      ...extra,
    }).expect(201);
    const agenda = await get(`/children/${childId}/agenda`).expect(200);
    return agenda.body.items.find(
      (o: { templateId: string }) => o.templateId === task.body.id,
    ).id;
  }

  async function submitted(childId: string, extra = {}): Promise<string> {
    const id = await newOccurrence(childId, extra);
    await post(`/occurrences/${id}/start`).expect(200);
    await post(`/occurrences/${id}/finish`).expect(200);
    return id;
  }

  const balance = async (childId: string): Promise<number> =>
    (await get(`/children/${childId}/points`).expect(200)).body.balance;
  const bonus = (childId: string, amount: number, key = randomUUID()) =>
    post(
      `/children/${childId}/points/bonuses`,
      { amount, note: 'Por ajudar a vó' },
      a.accessToken,
      key,
    );
  const newExperience = async (cost = 30, token = a.accessToken) =>
    (
      await post(
        '/experiences',
        { title: 'Cozinhar juntos', icon: 'ChefHat', cost },
        token,
      ).expect(201)
    ).body.id as string;
  const pendingIds = async (token = a.accessToken): Promise<string[]> =>
    (await get('/approvals/pending', token).expect(200)).body.items.map(
      (o: { id: string }) => o.id,
    );

  beforeAll(async () => {
    app = await createTestApp({ clock });
    a = await signUpFamily(app);
    b = await signUpFamily(app);
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  describe('fila de confirmação', () => {
    it('aprova em lote, credita cada uma uma vez só e guarda quem aprovou', async () => {
      const lia = await newChild();
      const ids = [
        await submitted(lia),
        await submitted(lia, { title: 'Lição', points: 20 }),
      ];
      expect(await pendingIds()).toEqual(expect.arrayContaining(ids));

      const res = await post('/approvals', { occurrenceIds: ids }).expect(200);
      expect(res.body.items.map((o: { status: string }) => o.status)).toEqual([
        'completed',
        'completed',
      ]);
      await post('/approvals', { occurrenceIds: ids }).expect(200); // duplo toque

      expect(await balance(lia)).toBe(30);
      const history = await get('/approvals').expect(200);
      expect(
        history.body.items.filter(
          (h: { childId: string }) => h.childId === lia,
        ),
      ).toHaveLength(2);
      expect(history.body.items[0]).toMatchObject({
        decision: 'approved',
        guardianName: 'Responsável',
        childName: 'Lia',
      });
      expect(await pendingIds()).not.toEqual(expect.arrayContaining(ids));
    });

    it('dois responsáveis aprovando ao mesmo tempo creditam uma vez', async () => {
      const lia = await newChild();
      const ids = [await submitted(lia), await submitted(lia)];
      const results = await Promise.all([
        post('/approvals', { occurrenceIds: ids }),
        post('/approvals', { occurrenceIds: [...ids].reverse() }),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(await balance(lia)).toBe(20);
    });

    it('devolver manda o recado, não mexe nos pontos e a criança tenta de novo', async () => {
      const lia = await newChild();
      await bonus(lia, 5).expect(201);
      const id = await submitted(lia);
      await post(`/occurrences/${id}/send-back`, { note: '  ' }).expect(400);
      const res = await post(`/occurrences/${id}/send-back`, {
        note: 'Quase lá!',
      }).expect(200);
      expect(res.body).toMatchObject({
        status: 'try_again',
        note: 'Quase lá!',
      });
      expect(await balance(lia)).toBe(5);

      await post(`/occurrences/${id}/try-again`).expect(200);
      await post(`/occurrences/${id}/finish`).expect(200);
      await post('/approvals', { occurrenceIds: [id] }).expect(200);
      expect(await balance(lia)).toBe(15);
    });

    it('lote é tudo ou nada: com uma que não foi enviada, nenhuma muda', async () => {
      const lia = await newChild();
      const ready = await submitted(lia);
      const notYet = await newOccurrence(lia, { title: 'Ler' });
      const res = await post('/approvals', {
        occurrenceIds: [ready, notYet],
      }).expect(409);
      expect(res.body.code).toBe('INVALID_TRANSITION');
      expect(await pendingIds()).toContain(ready);
      expect(await balance(lia)).toBe(0);
    });

    it('a criança não aprova; outra família não vê nem mexe', async () => {
      const lia = await newChild();
      const id = await submitted(lia);
      const child = await childSession(app, a.familyId, lia);
      const body = { occurrenceIds: [id] };
      await post('/approvals', body, child.accessToken).expect(403);
      await get('/approvals/pending', child.accessToken).expect(403);
      await post('/approvals', body, b.accessToken).expect(404);
      await post(
        `/occurrences/${id}/send-back`,
        { note: 'X' },
        b.accessToken,
      ).expect(404);
      expect(await pendingIds(b.accessToken)).toEqual([]);
      expect((await get('/approvals', b.accessToken)).body.items).toEqual([]);
      expect(await pendingIds()).toContain(id);
    });
  });

  describe('pedido de ajuda', () => {
    it('avisa uma vez, não muda a tarefa nem os pontos, e o responsável responde', async () => {
      const lia = await newChild();
      const id = await newOccurrence(lia);
      const { accessToken } = await childSession(app, a.familyId, lia);
      const asked = await post(
        `/occurrences/${id}/help`,
        {},
        accessToken,
      ).expect(200);
      const again = await post(
        `/occurrences/${id}/help`,
        {},
        accessToken,
      ).expect(200);
      expect(again.body.id).toBe(asked.body.id);
      expect((await get(`/occurrences/${id}`)).body.status).toBe('scheduled');
      expect(await balance(lia)).toBe(0);
      const notices = await get('/notifications').expect(200);
      expect(
        notices.body.items.filter(
          (n: { kind: string; refId: string }) =>
            n.kind === 'help' && n.refId === id,
        ),
      ).toHaveLength(1);

      const open = await get('/help-requests?open=true').expect(200);
      expect(open.body.items).toContainEqual(
        expect.objectContaining({ id: asked.body.id, acknowledgedAt: null }),
      );
      await post(
        `/help-requests/${asked.body.id}/acknowledge`,
        {},
        accessToken,
      ).expect(403);
      await post(
        `/help-requests/${asked.body.id}/acknowledge`,
        {},
        b.accessToken,
      ).expect(404);
      await post(`/help-requests/${asked.body.id}/acknowledge`).expect(200);
      const seen = await get(
        `/help-requests?occurrenceId=${id}`,
        accessToken,
      ).expect(200);
      expect(seen.body.items[0].acknowledgedByName).toBe('Responsável');
    });

    it('a criança não pede pela tarefa do irmão nem vê os pedidos dele', async () => {
      const lia = await newChild();
      const theo = await newChild('Theo');
      const id = await newOccurrence(theo);
      await post(`/occurrences/${id}/help`).expect(200);
      const { accessToken } = await childSession(app, a.familyId, lia);
      await post(`/occurrences/${id}/help`, {}, accessToken).expect(404);
      const list = await get('/help-requests', accessToken).expect(200);
      expect(list.body.items).toEqual([]);
    });
  });

  describe('pontos', () => {
    it('bônus exige a chave e não credita em dobro', async () => {
      const lia = await newChild();
      const key = randomUUID();
      await post(`/children/${lia}/points/bonuses`, {
        amount: 5,
        note: 'x',
      }).expect(400);
      await bonus(lia, 50, key).expect(201);
      await bonus(lia, 50, key).expect(201);
      expect(await balance(lia)).toBe(50);
      const theo = await newChild('Theo');
      await bonus(theo, 50, key).expect(409);
      const entries = await get(`/children/${lia}/points/entries`).expect(200);
      expect(entries.body.items).toEqual([
        expect.objectContaining({
          amount: 50,
          reason: 'bonus',
          note: 'Por ajudar a vó',
        }),
      ]);
    });

    it('saldo é só da própria criança e da própria família', async () => {
      const lia = await newChild();
      const theo = await newChild('Theo');
      const { accessToken } = await childSession(app, a.familyId, lia);
      await get(`/children/${lia}/points`, accessToken).expect(200);
      await get(`/children/${theo}/points`, accessToken).expect(404);
      await get(`/children/${lia}/points`, b.accessToken).expect(404);
      await get(`/children/${lia}/points/entries`, b.accessToken).expect(404);
      await post(
        `/children/${lia}/points/bonuses`,
        { amount: 5, note: 'x' },
        accessToken,
        randomUUID(),
      ).expect(403);
    });
  });

  describe('loja', () => {
    it('troca debita uma vez, avisa a família e não mexe no XP', async () => {
      const lia = await newChild();
      const id = await submitted(lia, { points: 40 });
      await post('/approvals', { occurrenceIds: [id] }).expect(200);
      const experienceId = await newExperience(30);
      const { accessToken } = await childSession(app, a.familyId, lia);
      const key = randomUUID();
      const redeem = () =>
        post(
          `/children/${lia}/redemptions`,
          { experienceId },
          accessToken,
          key,
        );
      const first = await redeem().expect(201);
      const second = await redeem().expect(201);
      expect(second.body).toEqual(first.body);
      expect(first.body).toMatchObject({
        id: key,
        cost: 30,
        status: 'pending',
        experience: { title: 'Cozinhar juntos' },
      });
      expect(await balance(lia)).toBe(10);

      const progress = await get(`/children/${lia}/progress`).expect(200);
      expect(
        progress.body.skills.find(
          (s: { skill: { id: string } }) => s.skill.id === SKILL_HOME,
        ).xp,
      ).toBe(1);

      await post(`/redemptions/${key}/fulfill`, {}, accessToken).expect(403);
      await post(`/redemptions/${key}/fulfill`, {}, b.accessToken).expect(404);
      const done = await post(`/redemptions/${key}/fulfill`).expect(200);
      expect(done.body.status).toBe('fulfilled');
      await post(`/redemptions/${key}/fulfill`).expect(200);
    });

    it('sem saldo = 422, e duas trocas ao mesmo tempo não passam do saldo (R2)', async () => {
      const lia = await newChild();
      const experienceId = await newExperience(30);
      const redeem = () =>
        post(
          `/children/${lia}/redemptions`,
          { experienceId },
          a.accessToken,
          randomUUID(),
        );
      const res = await redeem().expect(422);
      expect(res.body.code).toBe('INSUFFICIENT_BALANCE');
      await bonus(lia, 40).expect(201);
      const both = await Promise.all([redeem(), redeem()]);
      expect(both.map((r) => r.status).sort((x, y) => x - y)).toEqual([
        201, 422,
      ]);
      expect(await balance(lia)).toBe(10);
    });

    it('a ideia da criança só entra na loja quando o responsável define o custo', async () => {
      const lia = await newChild();
      const theo = await newChild('Theo');
      const asLia = await childSession(app, a.familyId, lia);
      const asTheo = await childSession(app, a.familyId, theo);
      const idea = { title: 'Pista de skate', icon: 'Bike' };
      const created = await post(
        `/children/${lia}/experience-suggestions`,
        idea,
        asLia.accessToken,
      ).expect(201);
      expect(created.body).toMatchObject({ status: 'suggested', cost: 0 });
      await post(
        `/children/${theo}/experience-suggestions`,
        idea,
        asLia.accessToken,
      ).expect(404);
      const { id } = created.body;
      const sees = async (token: string) =>
        (await get('/experiences', token).expect(200)).body.items.some(
          (e: { id: string }) => e.id === id,
        );
      expect(await sees(asLia.accessToken)).toBe(true);
      expect(await sees(asTheo.accessToken)).toBe(false);
      await bonus(lia, 500).expect(201);
      await post(
        `/children/${lia}/redemptions`,
        { experienceId: id },
        a.accessToken,
        randomUUID(),
      ).expect(422);

      const accepted = await http()
        .patch(`/experiences/${id}`)
        .set(bearer(a.accessToken))
        .send({ cost: 120 })
        .expect(200);
      expect(accepted.body).toMatchObject({ status: 'active', cost: 120 });
      expect(await sees(asTheo.accessToken)).toBe(true);
    });

    it('tirar da loja mantém a troca já feita', async () => {
      const lia = await newChild();
      await bonus(lia, 30).expect(201);
      const experienceId = await newExperience(30);
      const key = randomUUID();
      await post(
        `/children/${lia}/redemptions`,
        { experienceId },
        a.accessToken,
        key,
      ).expect(201);
      const remove = () =>
        http()
          .delete(`/experiences/${experienceId}`)
          .set(bearer(a.accessToken));
      await remove().expect(204);
      await remove().expect(204);
      const list = await get(
        `/redemptions?childId=${lia}&status=pending`,
      ).expect(200);
      expect(list.body.items).toEqual([
        expect.objectContaining({
          id: key,
          experience: { title: 'Cozinhar juntos', icon: 'ChefHat' },
        }),
      ]);
    });

    it('a criança vê só as próprias trocas, mesmo filtrando pelo irmão', async () => {
      const lia = await newChild();
      const theo = await newChild('Theo');
      await bonus(theo, 30).expect(201);
      await post(
        `/children/${theo}/redemptions`,
        { experienceId: await newExperience(30) },
        a.accessToken,
        randomUUID(),
      ).expect(201);
      const { accessToken } = await childSession(app, a.familyId, lia);
      for (const query of ['', `?childId=${theo}`]) {
        const res = await get(`/redemptions${query}`, accessToken).expect(200);
        expect(res.body.items).toEqual([]);
      }
    });

    it('CRUD é só do responsável e isolado entre famílias', async () => {
      const lia = await newChild();
      const id = await newExperience(30);
      const { accessToken } = await childSession(app, a.familyId, lia);
      const body = { title: 'Cinema', icon: 'Clapperboard', cost: 10 };
      await post('/experiences', body, accessToken).expect(403);
      await post('/experiences', { ...body, cost: 0 }).expect(400);
      for (const [token, status] of [
        [accessToken, 403],
        [b.accessToken, 404],
      ] as const) {
        await http()
          .patch(`/experiences/${id}`)
          .set(bearer(token))
          .send({ cost: 1 })
          .expect(status);
        await http()
          .delete(`/experiences/${id}`)
          .set(bearer(token))
          .expect(status);
      }
      expect((await get('/experiences', b.accessToken)).body.items).toEqual([]);
      const childB = await newChild('Bia', b);
      await post(
        `/children/${childB}/redemptions`,
        { experienceId: id },
        b.accessToken,
        randomUUID(),
      ).expect(422);
    });
  });

  describe('painel da semana e progresso', () => {
    it('mostra feitas, aguardando, habilidades e onde a criança precisou de apoio', async () => {
      const lia = await newChild();
      const done = await submitted(lia);
      await post(`/occurrences/${done}/send-back`, { note: 'Quase!' });
      await post(`/occurrences/${done}/try-again`).expect(200);
      await post(`/occurrences/${done}/help`).expect(200);
      await post(`/occurrences/${done}/finish`).expect(200);
      await post('/approvals', { occurrenceIds: [done] }).expect(200);
      await submitted(lia, { title: 'Lição' });
      await newOccurrence(lia, { title: 'Ler' });

      const res = await get(`/children/${lia}/week`).expect(200);
      expect(res.body).toMatchObject({
        from: '2026-12-07',
        to: '2026-12-13',
        today: '2026-12-09',
        done: 1,
        waiting: 1,
        pending: 1,
        total: 3,
        skills: [{ skill: { id: SKILL_HOME }, done: 1 }],
        needsSupport: [
          { title: 'Arrumar a cama', helpRequests: 1, retries: 1 },
        ],
      });
      const { accessToken } = await childSession(app, a.familyId, lia);
      const mine = await get(`/children/${lia}/week`, accessToken).expect(200);
      expect(mine.body).toMatchObject({ done: 1, needsSupport: [] });
    });

    it('conquistas aparecem e subir de nível avisa os responsáveis', async () => {
      const lia = await newChild('Luna');
      for (let i = 0; i < 5; i++) {
        const id = await newOccurrence(lia, { confirmationLevel: 'auto' });
        await post(`/occurrences/${id}/start`).expect(200);
        await post(`/occurrences/${id}/finish`).expect(200);
      }
      const { body } = await get(`/children/${lia}/progress`).expect(200);
      expect(
        body.skills.find(
          (s: { skill: { id: string } }) => s.skill.id === SKILL_HOME,
        ),
      ).toMatchObject({ xp: 5, level: 1 });
      expect(body.achievements).toContainEqual({
        code: 'first_task',
        earned: true,
      });
      expect(body.achievements).toContainEqual({
        code: 'first_experience',
        earned: false,
      });
      const notices = await get('/notifications').expect(200);
      expect(notices.body.items).toContainEqual(
        expect.objectContaining({
          kind: 'achievement',
          title: 'Luna subiu de nível',
          childId: lia,
        }),
      );
    });

    it('irmão e outra família = 404', async () => {
      const lia = await newChild();
      const theo = await newChild('Theo');
      const { accessToken } = await childSession(app, a.familyId, lia);
      for (const path of ['week', 'progress']) {
        await get(`/children/${theo}/${path}`, accessToken).expect(404);
        await get(`/children/${lia}/${path}`, b.accessToken).expect(404);
      }
    });
  });
});
