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

const NOW = new Date().toISOString();
const password = 'strong-password-123';

describe('Convite de responsável (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  const clock = new FixedClock(NOW);
  const http = () => request(app.getHttpServer());
  let n = 0;
  const newEmail = () => `convite-${Date.now()}-${n++}@exemplo.com`;
  const invite = async (family: TestFamily, email = newEmail()) =>
    (
      await http()
        .post('/invites')
        .set(bearer(family.accessToken))
        .send({ email })
        .expect(201)
    ).body;
  const pendingIds = async (family: TestFamily): Promise<string[]> =>
    (
      await http().get('/invites').set(bearer(family.accessToken)).expect(200)
    ).body.items.map((i: { id: string }) => i.id);

  beforeAll(async () => {
    app = await createTestApp({ clock });
    a = await signUpFamily(app);
    b = await signUpFamily(app);
  });
  beforeEach(() => clock.set(NOW));
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('convida, mostra a prévia, aceita e entra na mesma família', async () => {
    const created = await invite(a);
    expect(await pendingIds(a)).toContain(created.id);

    const preview = await http()
      .post('/invites/lookup')
      .send({ token: created.token })
      .expect(200);
    expect(preview.body).toMatchObject({
      familyName: 'Família Teste',
      email: created.email,
      invitedByName: 'Responsável',
    });

    const tokens = await http()
      .post('/invites/accept')
      .send({ token: created.token, displayName: 'Rafa', password })
      .expect(201);
    const me = await http()
      .get('/auth/me')
      .set(bearer(tokens.body.accessToken))
      .expect(200);
    expect(me.body).toMatchObject({
      role: 'guardian',
      familyId: a.familyId,
      name: 'Rafa',
      email: created.email,
    });
    await http()
      .post('/auth/sign-in')
      .send({ email: created.email, password })
      .expect(200);

    // Saiu dos pendentes, avisou quem já estava e entrou no histórico.
    expect(await pendingIds(a)).not.toContain(created.id);
    const notices = await http()
      .get('/notifications')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(notices.body.items[0]).toMatchObject({
      kind: 'invite',
      title: 'Rafa entrou na família',
    });
    const history = await http()
      .get('/family/history')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(history.body.items[0]).toMatchObject({
      guardianName: 'Rafa',
      action: 'invite.accepted',
    });
  });

  it('o convite só vale uma vez, mesmo com dois aceites juntos', async () => {
    const { token } = await invite(a);
    const accept = () =>
      http()
        .post('/invites/accept')
        .send({ token, displayName: 'Rafa', password });
    const statuses = (await Promise.all([accept(), accept()])).map(
      (r) => r.status,
    );
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    await accept().expect(404);
  });

  it('convidar de novo troca o link; o anterior para de valer', async () => {
    const first = await invite(a);
    const second = await invite(a, first.email);
    await http()
      .post('/invites/lookup')
      .send({ token: first.token })
      .expect(404);
    await http()
      .post('/invites/lookup')
      .send({ token: second.token })
      .expect(200);
  });

  it('vence em 7 dias', async () => {
    const { token, id } = await invite(a);
    clock.set(new Date(Date.parse(NOW) + 7 * 86_400_000).toISOString());
    const res = await http()
      .post('/invites/accept')
      .send({ token, displayName: 'Rafa', password })
      .expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
    const { PrismaService } = await import('../src/prisma/prisma.service.js');
    const row = await app
      .get(PrismaService)
      .familyInvite.findUnique({ where: { id } });
    expect(row?.acceptedAt).toBeNull();
  });

  it('e-mail que já tem conta = 409', async () => {
    const res = await http()
      .post('/invites')
      .set(bearer(a.accessToken))
      .send({ email: b.email })
      .expect(409);
    expect(res.body.code).toBe('ALREADY_EXISTS');
  });

  it('valida o corpo', async () => {
    await http()
      .post('/invites')
      .set(bearer(a.accessToken))
      .send({ email: 'nada' })
      .expect(400);
    await http()
      .post('/invites/accept')
      .send({ token: 'x', displayName: '', password: 'curta' })
      .expect(400);
  });

  it('cancelar derruba o link; repetir não dá erro', async () => {
    const { id, token } = await invite(a);
    await http()
      .delete(`/invites/${id}`)
      .set(bearer(a.accessToken))
      .expect(204);
    await http()
      .delete(`/invites/${id}`)
      .set(bearer(a.accessToken))
      .expect(204);
    await http().post('/invites/lookup').send({ token }).expect(404);
  });

  it('outra família não vê nem cancela o convite', async () => {
    const { id, token } = await invite(a);
    expect(await pendingIds(b)).not.toContain(id);
    await http()
      .delete(`/invites/${id}`)
      .set(bearer(b.accessToken))
      .expect(404);
    await http().post('/invites/lookup').send({ token }).expect(200);
    const history = await http()
      .get('/family/history')
      .set(bearer(b.accessToken))
      .expect(200);
    expect(history.body.items).toEqual([]);
  });

  it('a criança não convida nem vê o histórico', async () => {
    const childId = await createChild(app, a);
    const child = await childSession(app, a.familyId, childId);
    await http()
      .post('/invites')
      .set(bearer(child.accessToken))
      .send({ email: newEmail() })
      .expect(403);
    await http().get('/invites').set(bearer(child.accessToken)).expect(403);
    await http()
      .get('/family/history')
      .set(bearer(child.accessToken))
      .expect(403);
  });
});
