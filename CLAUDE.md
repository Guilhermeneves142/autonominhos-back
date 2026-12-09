# CLAUDE.md — Autonominhos (back)

Instruções para o Claude Code (e um bom ponto de partida para pessoas). API do Autonominhos
(Hackathon FIAP Fase 5) em **NestJS 12 + PostgreSQL**, decisão na
[ADR-0018](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0018-backend-nestjs-postgresql.md).
A documentação do produto (domínio, regras, ADRs) fica no repositório
[autonominhos-front](https://github.com/Guilhermeneves142/autonominhos-front), em `docs/`:
leia o [modelo de domínio](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/05-dominio.md) antes de criar tabela ou endpoint.

## Stack

| Peça | Escolha |
|---|---|
| Framework | NestJS 12 (ESM: imports relativos terminam em `.js`, sem `__dirname`) |
| Banco | PostgreSQL (`docker-compose.yml`) |
| ORM e migrations | Prisma 7 com `@prisma/adapter-pg`; cliente gerado em `src/generated/prisma` (não versionado) |
| Validação | Zod + `StandardSchemaValidationPipe` (`@Body({ schema })`, `@Param('id', { schema })`) |
| Configuração | `@nestjs/config` validado por `src/config/env.ts` (a API não sobe com variável errada) |
| Contrato | OpenAPI em `/docs` (JSON em `/docs-json`); o front gera os tipos a partir dele |
| Testes e lint | Vitest (`*.spec.ts` ao lado do código, e2e em `test/`) e oxlint |

O NestJS 12 e o Prisma 7 mudaram APIs: não confie na memória. Use as skills oficiais do Nest
em `.claude/skills/` e a documentação (https://docs.nestjs.com/llms.txt, https://www.prisma.io/docs).

## Estrutura

```
src/
├── main.ts              # sobe a app na porta configurada
├── app.setup.ts         # CORS, validação e OpenAPI (usado também pelos testes e2e)
├── app.module.ts        # módulo raiz: importa config, Prisma e os módulos de feature
├── config/env.ts        # esquema das variáveis de ambiente
├── prisma/              # PrismaService (um cliente só, global)
├── auth/                # cadastro, entrar, renovar, sair, eu (JWT + refresh token no Postgres)
├── familias/            # família e crianças (CRUD isolado por família)
├── health/              # GET /health (API + banco)
└── <feature>/           # um módulo por feature: controller, service, schemas Zod, testes
prisma/
├── schema.prisma        # modelo do banco (espelha docs/05-dominio.md)
└── migrations/          # SQL versionado (gerado por pnpm db:migrate)
```

Prontos: `auth` e `familias` (família + crianças). Previstos: convite de responsável e pareamento do
aparelho da criança, `tarefas` (modelos e ocorrências), `aprovacoes`, `pontos` (extrato, experiências,
trocas), `escola`, `notificacoes`.

## Login (como funciona)

- `@nestjs/authentication`: **toda rota é fechada por padrão** (guard global). Rota aberta leva `@Public()`.
- Token de acesso JWT de 15 min (`JWT_SECRET`, mínimo 32 caracteres) + refresh token de 30 dias, de uso único
  e com rotação; reuso revoga a família inteira. Os refresh tokens ficam no Postgres (`PrismaRefreshTokenStore`).
- `JwtAuth` recarrega o responsável do banco a cada requisição. No controller:
  `@CurrentUser('familyId') familyId` e passe para o service, que filtra por ele.
- Entrar é `POST` com `@HttpCode(200)`. Senha errada e e-mail inexistente respondem igual (401).
- Em teste, baixe o custo do hash: `overrideProvider(PasswordHasher).useValue(new PasswordHasher({ logN: 10 }))`
  (veja `test/helpers.ts`, que também tem `signUpFamily` e `deleteFamilies`).

## Regras — inegociáveis

1. **Família é a fronteira de segurança.** Toda consulta filtra por `familyId` do usuário logado
   (direto ou via `childId → child.familyId`) **dentro do `where`**, nunca depois de carregar.
   Registro de outra família = 404. Cada feature nova tem teste que tenta ler dado de outra família.
2. **Pontos são um extrato imutável** (`PointEntry`). Saldo = soma de `amount`; nunca grave saldo.
   `refId` é único: aprovar duas vezes não credita em dobro (pegue o erro `P2002` e responda 409).
3. **Aprovar, devolver, trocar pontos e pedir ajuda são transações** (`prisma.$transaction`).
   Nada de chamada HTTP ou fila dentro da transação.
4. **Máquina de estados da ocorrência** segue o `docs/05-dominio.md`. Transição inválida = 409.
5. **Não punitivo** ([ADR-0010](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0010-gamificacao-nao-punitiva.md)): `tentar_de_novo`
   e `nao_realizada` não tiram pontos. Mensagens de erro e textos em pt-BR, tom gentil.
6. **Enums e nomes iguais aos do front** (`@app/domain`): `agendada`, `em_andamento`, `responsavel`…
7. **Controller fino:** valida (Zod), chama o service, devolve. Regra fica no service.
   Documente cada status de resposta (`@ApiOkResponse`, `@ApiConflictResponse`…).
8. **Segredos só no `.env`** (veja `.env.example`). Nunca versionar `.env` nem logar senha ou token.

## Comandos

```bash
pnpm install            # também gera o cliente do Prisma
cp .env.example .env
pnpm db:up              # Postgres no Docker
pnpm db:migrate         # aplica migrations (e cria uma nova se o schema mudou: --name <nome>)
pnpm start:dev          # http://localhost:3333 · docs em /docs
pnpm lint
pnpm test               # unitários
pnpm test:e2e           # e2e (precisa do banco de pé)
pnpm typecheck
pnpm build
```

Sem Docker: `npx prisma dev --detach` sobe um Postgres local e imprime a URL para o `DATABASE_URL`.

**Pronto = `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm test:e2e` passando.**
Mudou o banco → migration nova no mesmo commit (nunca edite migration já aplicada).

## Documentação

Decisão de arquitetura nova → ADR no repositório do front (`docs/adr/`), não aqui.

## Commits

Mensagens em português, no imperativo, curtas (`Adiciona aprovação em lote`).
Não incluir linhas de coautoria nem menção a ferramentas de IA (`Co-Authored-By`, "Generated with" etc.).
