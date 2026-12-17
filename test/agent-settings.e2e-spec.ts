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

describe('Agent settings (e2e)', () => {
  let app: INestApplication;
  let a: TestFamily;
  let b: TestFamily;
  const http = () => request(app.getHttpServer());
  const KEY = 'sk-ant-api03-chave-de-teste-0000';

  beforeAll(async () => {
    app = await createTestApp();
    a = await signUpFamily(app);
    b = await signUpFamily(app);
  });
  afterAll(async () => {
    await deleteFamilies(app, [a.familyId, b.familyId]);
    await app.close();
  });

  it('saves the key encrypted, never returns it in settings and hands it to the agent', async () => {
    const empty = await http()
      .get('/agent/settings')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(empty.body).toMatchObject({ configured: false, last4: null });
    await http()
      .get('/agent/credentials')
      .set(bearer(a.accessToken))
      .expect(404);

    await http()
      .put('/agent/settings/api-key')
      .set(bearer(a.accessToken))
      .send({ apiKey: 'qualquer-coisa-que-nao-e-chave' })
      .expect(400);
    const saved = await http()
      .put('/agent/settings/api-key')
      .set(bearer(a.accessToken))
      .send({ apiKey: KEY })
      .expect(200);
    expect(saved.body).toMatchObject({ configured: true, last4: '0000' });
    expect(JSON.stringify(saved.body)).not.toContain(KEY);

    const creds = await http()
      .get('/agent/credentials')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(creds.body.apiKey).toBe(KEY);
  });

  it('is per family and removable', async () => {
    const other = await http()
      .get('/agent/settings')
      .set(bearer(b.accessToken))
      .expect(200);
    expect(other.body.configured).toBe(false);
    await http()
      .get('/agent/credentials')
      .set(bearer(b.accessToken))
      .expect(404);

    await http()
      .delete('/agent/settings/api-key')
      .set(bearer(a.accessToken))
      .expect(204);
    await http()
      .delete('/agent/settings/api-key')
      .set(bearer(a.accessToken))
      .expect(204);
    const after = await http()
      .get('/agent/settings')
      .set(bearer(a.accessToken))
      .expect(200);
    expect(after.body.configured).toBe(false);
  });

  it('is for guardians only', async () => {
    const childId = await createChild(app, a);
    const child = await childSession(app, a.familyId, childId);
    await http()
      .get('/agent/settings')
      .set(bearer(child.accessToken))
      .expect(403);
    await http()
      .get('/agent/credentials')
      .set(bearer(child.accessToken))
      .expect(403);
  });
});
