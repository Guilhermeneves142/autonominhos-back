import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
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

describe('Preferências de acessibilidade (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  let lia: string;
  let theo: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    b = await signUpFamily(app);
    lia = await createChild(app, a, { name: 'Lia' });
    theo = await createChild(app, a, { name: 'Theo' });
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('criança nova começa com as preferências padrão', async () => {
    const res = await http()
      .get(`/children/${lia}/preferences`)
      .set(bearer(a.accessToken))
      .expect(200);
    expect(res.body).toEqual({
      fontLevel: 2,
      theme: 'light',
      contrast: 'standard',
      readingFont: 'standard',
      extraSpacing: false,
      complexity: 'standard',
      reducedMotion: false,
      sounds: true,
    });
  });

  it('PATCH altera só os campos enviados', async () => {
    const res = await http()
      .patch(`/children/${lia}/preferences`)
      .set(bearer(a.accessToken))
      .send({ fontLevel: 4, complexity: 'simple', reducedMotion: true })
      .expect(200);
    expect(res.body).toMatchObject({
      fontLevel: 4,
      complexity: 'simple',
      reducedMotion: true,
      theme: 'light',
      sounds: true,
    });
    const again = await http()
      .get(`/children/${lia}/preferences`)
      .set(bearer(a.accessToken))
      .expect(200);
    expect(again.body.fontLevel).toBe(4);
  });

  it('não altera a outra criança', async () => {
    const res = await http()
      .get(`/children/${theo}/preferences`)
      .set(bearer(a.accessToken))
      .expect(200);
    expect(res.body.fontLevel).toBe(2);
  });

  it('valida os valores (400)', async () => {
    const auth = bearer(a.accessToken);
    const url = `/children/${lia}/preferences`;
    await http().patch(url).set(auth).send({ fontLevel: 9 }).expect(400);
    await http().patch(url).set(auth).send({ theme: 'roxo' }).expect(400);
    await http().patch(url).set(auth).send({}).expect(400);
  });

  it('o histórico registra quem alterou', async () => {
    const entries = await app.get(PrismaService).auditEntry.findMany({
      where: { familyId: a.familyId, action: 'preferences.updated' },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].summary).toBe('Alterou as preferências de Lia');
  });

  it('a criança lê as próprias preferências mas não as altera', async () => {
    const session = await childSession(app, a.familyId, lia);
    const asLia = bearer(session.accessToken);
    const res = await http()
      .get(`/children/${lia}/preferences`)
      .set(asLia)
      .expect(200);
    expect(res.body.fontLevel).toBe(4);
    await http()
      .patch(`/children/${lia}/preferences`)
      .set(asLia)
      .send({ fontLevel: 1 })
      .expect(403);
    await http().get(`/children/${theo}/preferences`).set(asLia).expect(404);
    await http().get('/me/preferences').set(asLia).expect(403);
  });

  it('outra família recebe 404 e nada muda', async () => {
    const asB = bearer(b.accessToken);
    await http().get(`/children/${lia}/preferences`).set(asB).expect(404);
    await http()
      .patch(`/children/${lia}/preferences`)
      .set(asB)
      .send({ fontLevel: 1 })
      .expect(404);
    const res = await http()
      .get(`/children/${lia}/preferences`)
      .set(bearer(a.accessToken))
      .expect(200);
    expect(res.body.fontLevel).toBe(4);
  });

  it('o responsável lê e altera as próprias preferências', async () => {
    const auth = bearer(a.accessToken);
    const before = await http().get('/me/preferences').set(auth).expect(200);
    expect(before.body.theme).toBe('light');
    const res = await http()
      .patch('/me/preferences')
      .set(auth)
      .send({ theme: 'dark', contrast: 'high' })
      .expect(200);
    expect(res.body).toMatchObject({ theme: 'dark', contrast: 'high' });
    const other = await http()
      .get('/me/preferences')
      .set(bearer(b.accessToken))
      .expect(200);
    expect(other.body.theme).toBe('light');
  });

  it('exige login', async () => {
    await http().get(`/children/${lia}/preferences`).expect(401);
  });
});
