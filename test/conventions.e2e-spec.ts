import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  bearer,
  childSession,
  createChild,
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

/** Peças compartilhadas (ADR-0019): formato de erro, papéis e sessão da criança. */
describe('Convenções da API (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let childId: string;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    childId = await createChild(app, a);
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId]);
    await app.close();
  });

  describe('formato de erro único', () => {
    it('401 sem token', async () => {
      const res = await http().get('/family').expect(401);
      expect(res.body).toEqual({
        statusCode: 401,
        code: 'UNAUTHENTICATED',
        message: expect.any(String),
      });
    });

    it('400 de validação traz details por campo, em pt-BR', async () => {
      const res = await http()
        .post('/children')
        .set(bearer(a.accessToken))
        .send({ name: '' })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION');
      expect(res.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: 'name' })]),
      );
      const birthYear = res.body.details.find(
        (d: { path: string }) => d.path === 'birthYear',
      );
      expect(birthYear.message).toMatch(/esperado|inválid/i);
    });

    it('400 em parâmetro que não é uuid', async () => {
      const res = await http()
        .get('/children/abc')
        .set(bearer(a.accessToken))
        .expect(400);
      expect(res.body.code).toBe('VALIDATION');
    });

    it('404 de rota inexistente, em pt-BR', async () => {
      const res = await http()
        .get('/does-not-exist')
        .set(bearer(a.accessToken))
        .expect(404);
      expect(res.body).toEqual({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: expect.any(String),
      });
    });

    it('409 ALREADY_EXISTS em e-mail repetido', async () => {
      const res = await http()
        .post('/auth/sign-up')
        .send({
          familyName: 'X',
          displayName: 'Y',
          email: a.email,
          password: 'strong-password-123',
        })
        .expect(409);
      expect(res.body.code).toBe('ALREADY_EXISTS');
    });

    it('401 INVALID_CREDENTIALS com senha errada', async () => {
      const res = await http()
        .post('/auth/sign-in')
        .send({ email: a.email, password: 'errada-123' })
        .expect(401);
      expect(res.body).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'E-mail ou senha incorretos.',
      });
    });
  });

  describe('papéis', () => {
    it('a criança vê quem ela é em /auth/me', async () => {
      const child = await childSession(app, a.familyId, childId);
      const res = await http()
        .get('/auth/me')
        .set(bearer(child.accessToken))
        .expect(200);
      expect(res.body).toMatchObject({
        role: 'child',
        childId,
        familyId: a.familyId,
        name: 'Lia',
      });
    });

    it('token de criança em rota de responsável = 403 FORBIDDEN', async () => {
      const child = await childSession(app, a.familyId, childId);
      const res = await http()
        .get('/children')
        .set(bearer(child.accessToken))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('revogar o pareamento encerra a sessão da criança', async () => {
      const child = await childSession(app, a.familyId, childId);
      await http().get('/auth/me').set(bearer(child.accessToken)).expect(200);
      const { PrismaService } = await import('../src/prisma/prisma.service.js');
      await app.get(PrismaService).devicePairing.update({
        where: { id: child.pairingId },
        data: { revokedAt: new Date() },
      });
      await http().get('/auth/me').set(bearer(child.accessToken)).expect(401);
    });
  });

  it('PATCH /family altera o fuso (valida o nome IANA)', async () => {
    await http()
      .patch('/family')
      .set(bearer(a.accessToken))
      .send({ timezone: 'Lua/Base' })
      .expect(400);
    const res = await http()
      .patch('/family')
      .set(bearer(a.accessToken))
      .send({ timezone: 'America/Manaus' })
      .expect(200);
    expect(res.body.timezone).toBe('America/Manaus');
  });
});
