import type { INestApplication } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    // Custo baixo do hash: o padrão leva ~0,3 s e 128 MiB por senha.
    .overrideProvider(PasswordHasher)
    .useValue(new PasswordHasher({ logN: 10 }))
    .compile();
  const app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

export interface TestFamily {
  email: string;
  accessToken: string;
  refreshToken: string;
  familyId: string;
}

let counter = 0;

/** Cadastra uma família nova (e-mail único) e devolve a sessão. */
export async function signUpFamily(app: INestApplication): Promise<TestFamily> {
  const email = `teste-${Date.now()}-${counter++}@exemplo.com`;
  const res = await request(app.getHttpServer())
    .post('/auth/cadastro')
    .send({ familyName: 'Família Teste', displayName: 'Responsável', email, password: 'senha-forte-123' })
    .expect(201);
  return {
    email,
    accessToken: res.body.tokens.accessToken,
    refreshToken: res.body.tokens.refreshToken,
    familyId: res.body.user.familyId,
  };
}

/** Apaga as famílias de teste (as tabelas ligadas caem em cascata). */
export async function deleteFamilies(app: INestApplication, familyIds: string[]): Promise<void> {
  await app.get(PrismaService).family.deleteMany({ where: { id: { in: familyIds } } });
}

export const childBody = {
  name: 'Lia',
  birthYear: new Date().getFullYear() - 8,
  grade: '3º ano',
  avatar: 'rocket',
  color: '#ffc93c',
};
