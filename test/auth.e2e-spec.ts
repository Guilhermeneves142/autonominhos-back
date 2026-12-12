import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  createTestApp,
  deleteFamilies,
  signUpFamily,
  type TestFamily,
} from './helpers.js';

describe('Authentication (e2e)', () => {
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

  it('signs up the family and returns only the tokens; the user comes from GET /auth/me', async () => {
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

  it('the access JWT carries only the identifier and the role, no personal data', async () => {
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

  it('refuses a repeated e-mail with 409', async () => {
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

  it('refuses a short password and an invalid e-mail with 400', async () => {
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

  it('signs in with the right password and answers 200', async () => {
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

  it('answers the same for a wrong password and an unknown e-mail (401)', async () => {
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

  it('GET /auth/me returns the signed-in guardian', async () => {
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

  it('GET /auth/me refuses a fake token', async () => {
    await http()
      .get('/auth/me')
      .set('Authorization', 'Bearer token.falso.aqui')
      .expect(401);
  });

  it('refreshes the token pair and the refresh token is valid only once', async () => {
    const family = await newFamily();
    const first = await http()
      .post('/auth/refresh')
      .send({ refreshToken: family.refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(family.refreshToken);

    // Reusing an already spent token is a sign of theft: 401 and the whole family is revoked.
    await http()
      .post('/auth/refresh')
      .send({ refreshToken: family.refreshToken })
      .expect(401);
    await http()
      .post('/auth/refresh')
      .send({ refreshToken: first.body.refreshToken })
      .expect(401);
  });

  it('signing out invalidates the refresh token', async () => {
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
