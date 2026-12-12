import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

describe('Autenticação (e2e)', () => {
  let app: INestApplication;
  const families: string[] = [];

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await deleteFamilies(app, families);
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  async function newFamily(): Promise<TestFamily> {
    const family = await signUpFamily(app);
    families.push(family.familyId);
    return family;
  }

  it('cadastra a família e devolve só os tokens; o usuário vem de GET /auth/me', async () => {
    const email = `novo-${Date.now()}@exemplo.com`;
    const res = await http()
      .post('/auth/sign-up')
      .send({
        familyName: 'Silva',
        displayName: 'Ana',
        email: email.toUpperCase(),
        password: 'strong-password-123',
      })
      .expect(201);

    expect(Object.keys(res.body).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'refreshToken',
      'tokenType',
    ]);
    expect(res.body.tokenType).toBe('Bearer');

    const me = await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    families.push(me.body.familyId);
    expect(me.body).toMatchObject({ role: 'guardian', email, name: 'Ana' });
    expect(me.body.passwordHash).toBeUndefined();
  });

  it('o JWT de acesso leva só o identificador e o papel, sem dados pessoais', async () => {
    const family = await newFamily();
    const res = await http()
      .post('/auth/sign-in')
      .send({ email: family.email, password: 'strong-password-123' })
      .expect(200);
    const payload = JSON.parse(
      Buffer.from(res.body.accessToken.split('.')[1], 'base64url').toString(),
    );
    expect(payload.sub).toBe(family.guardianId);
    expect(payload.role).toBe('guardian');
    expect(Object.keys(payload).sort()).toEqual([
      'exp',
      'iat',
      'jti',
      'role',
      'sub',
    ]);
    expect(res.body.accessToken).not.toContain(
      Buffer.from(family.email).toString('base64url'),
    );
  });

  it('recusa e-mail repetido com 409', async () => {
    const family = await newFamily();
    await http()
      .post('/auth/sign-up')
      .send({
        familyName: 'Outra',
        displayName: 'Bia',
        email: family.email,
        password: 'strong-password-123',
      })
      .expect(409);
  });

  it('recusa senha curta e e-mail inválido com 400', async () => {
    await http()
      .post('/auth/sign-up')
      .send({
        familyName: 'X',
        displayName: 'Y',
        email: 'a@b.com',
        password: '123',
      })
      .expect(400);
    await http()
      .post('/auth/sign-up')
      .send({
        familyName: 'X',
        displayName: 'Y',
        email: 'not-an-email',
        password: 'strong-password-123',
      })
      .expect(400);
  });

  it('entra com a senha certa e responde 200', async () => {
    const family = await newFamily();
    const res = await http()
      .post('/auth/sign-in')
      .send({ email: family.email, password: 'strong-password-123' })
      .expect(200);
    expect(res.body).toMatchObject({
      tokenType: 'Bearer',
      accessToken: expect.any(String),
      refreshToken: expect.any(String),
      expiresIn: 900,
    });
    expect(res.body.user).toBeUndefined();
  });

  it('responde igual para senha errada e e-mail inexistente (401)', async () => {
    const family = await newFamily();
    const wrongPassword = await http()
      .post('/auth/sign-in')
      .send({ email: family.email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await http()
      .post('/auth/sign-in')
      .send({ email: 'ninguem@exemplo.com', password: 'wrong-password' })
      .expect(401);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it('GET /auth/me devolve o responsável logado', async () => {
    const family = await newFamily();
    const res = await http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${family.accessToken}`)
      .expect(200);
    expect(res.body).toMatchObject({
      email: family.email,
      familyId: family.familyId,
    });
  });

  it('GET /auth/me recusa token falso', async () => {
    await http()
      .get('/auth/me')
      .set('Authorization', 'Bearer token.falso.aqui')
      .expect(401);
  });

  it('renova o par de tokens e o refresh token só vale uma vez', async () => {
    const family = await newFamily();
    const first = await http()
      .post('/auth/refresh')
      .send({ refreshToken: family.refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(family.refreshToken);

    // Reusar o token já gasto é sinal de roubo: 401 e a família inteira é revogada.
    await http()
      .post('/auth/refresh')
      .send({ refreshToken: family.refreshToken })
      .expect(401);
    await http()
      .post('/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
  });

  it('sair invalida o refresh token', async () => {
    const family = await newFamily();
    await http()
      .post('/auth/sign-out')
      .send({ refreshToken: family.refreshToken })
      .expect(204);
    await http()
      .post('/auth/refresh')
      .send({ refreshToken: family.refreshToken })
      .expect(401);
  });
});
