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

  it('cadastra a família com o primeiro responsável e devolve a sessão', async () => {
    const email = `novo-${Date.now()}@exemplo.com`;
    const res = await http()
      .post('/auth/cadastro')
      .send({
        familyName: 'Silva',
        displayName: 'Ana',
        email: email.toUpperCase(),
        password: 'senha-forte-123',
      })
      .expect(201);
    families.push(res.body.user.familyId);

    expect(res.body.user).toMatchObject({
      role: 'responsavel',
      email,
      name: 'Ana',
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.tokens.accessToken).toEqual(expect.any(String));
    expect(res.body.tokens.refreshToken).toEqual(expect.any(String));
  });

  it('recusa e-mail repetido com 409', async () => {
    const family = await newFamily();
    await http()
      .post('/auth/cadastro')
      .send({
        familyName: 'Outra',
        displayName: 'Bia',
        email: family.email,
        password: 'senha-forte-123',
      })
      .expect(409);
  });

  it('recusa senha curta e e-mail inválido com 400', async () => {
    await http()
      .post('/auth/cadastro')
      .send({
        familyName: 'X',
        displayName: 'Y',
        email: 'a@b.com',
        password: '123',
      })
      .expect(400);
    await http()
      .post('/auth/cadastro')
      .send({
        familyName: 'X',
        displayName: 'Y',
        email: 'nao-e-email',
        password: 'senha-forte-123',
      })
      .expect(400);
  });

  it('entra com a senha certa e responde 200', async () => {
    const family = await newFamily();
    const res = await http()
      .post('/auth/entrar')
      .send({ email: family.email, password: 'senha-forte-123' })
      .expect(200);
    expect(res.body.tokens.accessToken).toEqual(expect.any(String));
  });

  it('responde igual para senha errada e e-mail inexistente (401)', async () => {
    const family = await newFamily();
    const wrongPassword = await http()
      .post('/auth/entrar')
      .send({ email: family.email, password: 'senha-errada' })
      .expect(401);
    const unknownEmail = await http()
      .post('/auth/entrar')
      .send({ email: 'ninguem@exemplo.com', password: 'senha-errada' })
      .expect(401);
    expect(wrongPassword.body.message).toBe(unknownEmail.body.message);
  });

  it('GET /auth/eu devolve o responsável logado', async () => {
    const family = await newFamily();
    const res = await http()
      .get('/auth/eu')
      .set('Authorization', `Bearer ${family.accessToken}`)
      .expect(200);
    expect(res.body).toMatchObject({
      email: family.email,
      familyId: family.familyId,
    });
  });

  it('GET /auth/eu recusa token falso', async () => {
    await http()
      .get('/auth/eu')
      .set('Authorization', 'Bearer token.falso.aqui')
      .expect(401);
  });

  it('renova o par de tokens e o refresh token só vale uma vez', async () => {
    const family = await newFamily();
    const first = await http()
      .post('/auth/renovar')
      .send({ refreshToken: family.refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(family.refreshToken);

    // Reusar o token já gasto é sinal de roubo: 401 e a família inteira é revogada.
    await http()
      .post('/auth/renovar')
      .send({ refreshToken: family.refreshToken })
      .expect(401);
    await http()
      .post('/auth/renovar')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
  });

  it('sair invalida o refresh token', async () => {
    const family = await newFamily();
    await http()
      .post('/auth/sair')
      .send({ refreshToken: family.refreshToken })
      .expect(204);
    await http()
      .post('/auth/renovar')
      .send({ refreshToken: family.refreshToken })
      .expect(401);
  });
});
