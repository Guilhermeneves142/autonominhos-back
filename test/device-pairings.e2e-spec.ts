import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { FixedClock } from '../src/common/time/clock.js';
import { AttemptLimiter } from '../src/pairings/attempt-limiter.js';
import {
  bearer,
  createChild,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

const NOW = new Date().toISOString();

describe('Pareamento do aparelho da criança (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let childId: string;
  let siblingId: string;
  const clock = new FixedClock(NOW);
  const http = () => request(app.getHttpServer());
  const generate = async () =>
    (
      await http()
        .post('/device-pairings')
        .set(bearer(a.accessToken))
        .send({ childId })
        .expect(201)
    ).body;
  const claim = (code: string) =>
    http()
      .post('/device-pairings/claim')
      .send({ code, deviceName: 'Tablet da sala' });
  const devices = async (family: TestFamily) =>
    (
      await http()
        .get('/device-pairings')
        .set(bearer(family.accessToken))
        .expect(200)
    ).body.items;
  /** Um código que com certeza não é o gerado. */
  const wrong = (code: string) =>
    String((Number(code) + 1) % 1_000_000).padStart(6, '0');

  beforeAll(async () => {
    app = await createTestApp({ clock });
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    childId = await createChild(app, a);
    siblingId = await createChild(app, a, { name: 'Theo' });
  });
  beforeEach(() => {
    clock.set(NOW);
    app.get(AttemptLimiter)['attempts'].clear();
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('gera o código, pareia, e a criança vê só o que é dela', async () => {
    const { id, code } = await generate();
    const tokens = await claim(code).expect(200);
    const child = bearer(tokens.body.accessToken);

    const me = await http().get('/auth/me').set(child).expect(200);
    expect(me.body).toMatchObject({ role: 'child', childId, pairingId: id });
    await http().get(`/children/${childId}`).set(child).expect(200);
    await http().get(`/children/${childId}/preferences`).set(child).expect(200);
    await http().get(`/children/${siblingId}`).set(child).expect(404);
    await http().get('/family').set(child).expect(403);
    await http().get('/device-pairings').set(child).expect(403);

    expect(await devices(a)).toContainEqual({
      id,
      childId,
      deviceName: 'Tablet da sala',
      pairedAt: NOW,
    });
    const history = await http()
      .get('/family/history')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(history.body.items[0]).toMatchObject({
      guardianName: null,
      action: 'pairing.claimed',
      summary: '"Tablet da sala" entrou no perfil de Lia',
    });
  });

  it('desconectar derruba a sessão na hora, inclusive a renovação', async () => {
    const { id, code } = await generate();
    const { body } = await claim(code).expect(200);
    await http()
      .delete(`/device-pairings/${id}`)
      .set(bearer(a.accessToken))
      .expect(204);
    await http().get('/auth/me').set(bearer(body.accessToken)).expect(401);
    const renewed = await http()
      .post('/auth/refresh')
      .send({ refreshToken: body.refreshToken });
    if (renewed.status === 200) {
      await http()
        .get('/auth/me')
        .set(bearer(renewed.body.accessToken))
        .expect(401);
    }
    await http()
      .delete(`/device-pairings/${id}`)
      .set(bearer(a.accessToken))
      .expect(204);
  });

  it('o código só vale uma vez, mesmo com dois aparelhos juntos', async () => {
    const { code } = await generate();
    const statuses = (await Promise.all([claim(code), claim(code)])).map(
      (r) => r.status,
    );
    expect(statuses.toSorted((x, y) => x - y)).toEqual([200, 404]);
  });

  it('código novo anula o anterior', async () => {
    const first = await generate();
    const second = await generate();
    if (first.code !== second.code) await claim(first.code).expect(404);
    await claim(second.code).expect(200);
  });

  it('vence em 10 minutos', async () => {
    const { code } = await generate();
    clock.set(new Date(Date.parse(NOW) + 10 * 60_000).toISOString());
    const res = await claim(code).expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });

  it('muitas tentativas erradas = 429, até com o código certo', async () => {
    const { code } = await generate();
    for (let i = 0; i < 10; i++) await claim(wrong(code)).expect(404);
    const res = await claim(code).expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
  });

  it('uma rajada simultânea não passa do limite', async () => {
    const { code } = await generate();
    const statuses = (
      await Promise.all(Array.from({ length: 40 }, () => claim(wrong(code))))
    ).map((r) => r.status);
    expect(statuses.filter((s) => s === 404)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(30);
  });

  it('valida o formato do código', async () => {
    await claim('12ab').expect(400);
  });

  it('outra família não gera código, não vê e não desconecta', async () => {
    await http()
      .post('/device-pairings')
      .set(bearer(b.accessToken))
      .send({ childId })
      .expect(404);
    const { id, code } = await generate();
    const { body } = await claim(code).expect(200);
    expect(await devices(b)).toEqual([]);
    await http()
      .delete(`/device-pairings/${id}`)
      .set(bearer(b.accessToken))
      .expect(404);
    await http().get('/auth/me').set(bearer(body.accessToken)).expect(200);
  });
});
