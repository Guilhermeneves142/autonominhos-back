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
| Validação | Zod 4 + `StandardSchemaValidationPipe` (`@Body({ schema })`, `@Param('id', idParam)`), mensagens pt-BR |
| Configuração | `@nestjs/config` validado por `src/config/env.ts` (a API não sobe com variável errada) |
| Contrato | OpenAPI em `/docs` (JSON em `/docs-json`); o front gera os tipos a partir dele |
| Testes e lint | Vitest (`*.spec.ts` ao lado do código, e2e em `test/`) e oxlint |

O NestJS 12 e o Prisma 7 mudaram APIs: não confie na memória. Use as skills oficiais do Nest
em `.claude/skills/` e a documentação (https://docs.nestjs.com/llms.txt, https://www.prisma.io/docs).

## Estrutura

```
src/
├── main.ts              # sobe a app na porta configurada
├── app.setup.ts         # CORS, Zod pt-BR, filtro de erros, OpenAPI (usado também pelos testes e2e)
├── app.module.ts        # módulo raiz: config, Prisma, Time, Auth e os módulos de feature
├── openapi.ts           # pnpm openapi → openapi.json (contrato com o front)
├── config/env.ts        # esquema das variáveis de ambiente
├── prisma/              # PrismaService (um cliente só, global)
├── common/              # peças compartilhadas (abaixo): use, não reinvente
├── auth/                # cadastro, entrar, renovar, sair, eu; papéis (@Roles)
├── families/            # família, crianças e histórico
├── invites/             # convite de outro responsável (link)
├── pairings/            # aparelho da criança (código de 6 dígitos)
├── points/              # saldo, extrato e bônus. LedgerService: o ÚNICO que grava no extrato;
│                        #   CompletionService: o que acontece quando uma tarefa é concluída (pontos + nível)
├── approvals/           # fila de confirmação: aprovar (lote), devolver, histórico
├── help-requests/       # "preciso de ajuda"
├── experiences/         # loja: experiências, ideias da criança e trocas
├── progress/            # painel da semana, XP e conquistas (só leitura, calculado do histórico)
├── tasks/               # GABARITO: modelos, blocos de escolha, ocorrências e máquina de estados
├── health/              # GET /health (API + banco)
└── <feature>/           # pnpm new:module <nome> (templates/module)
prisma/
├── schema.prisma        # modelo do banco (ADR-0020)
├── migrations/          # SQL versionado (CHECKs e triggers escritos à mão no fim do arquivo)
└── seed.ts              # Família Andrade (pnpm db:seed)
docs/checklist-modulo.md # o que todo módulo precisa ter antes do PR
```

Prontos: `auth`, `families`, `invites`, `pairings`, `points`, `approvals`, `help-requests`, `experiences`, `progress`, `tasks`, `preferences` (A01–A05 da criança e do responsável), `school-events` (agenda escolar), `notifications` (avisos e escolhas de cada responsável; outros módulos chamam `NotificationsService.notify(tx, …)`, que já respeita as escolhas). Divisão entre os quatro devs:

| Módulo | Escopo | Pontos de integração prontos |
|---|---|---|
| 1 | Convite de responsável, pareamento do aparelho e preferências (feitos) | `src/invites`, `src/pairings`, `src/preferences` ([ADR-0025](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0025-convite-e-pareamento.md)) |
| 2 | Tarefas e ocorrências | Já feito (`src/tasks`); evolui a partir dele |
| 3 | Aprovações, pontos, experiências, trocas, ajuda, painel da semana e progresso (feitos) | Concluiu uma ocorrência em outro lugar? Chame `CompletionService.complete(tx, …)` no mesmo `tx`; decisões na [ADR-0026](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0026-xp-e-conquistas-calculados.md) |
| 4 | Escola e notificações (feitas) | Ocorrência que chega em `submitted` (em `OccurrencesService.act`) é o gancho do aviso "aguardando você" |

## Convenções (ADR-0019) e peças compartilhadas

- **Tudo em inglês no código**: nomes, rotas (plural, kebab-case: `/choice-groups`), campos JSON (camelCase), valores de enum (`in_progress`), códigos de erro (`NOT_FOUND`). Ficam em pt-BR: **comentários e nomes de teste**, o texto que o usuário lê (mensagens de erro, validação, histórico) e os dados de exemplo (seed).
- Lista = `{ items }`; paginada = `{ items, nextCursor }` (`pageQuerySchema`, `cursorWhere`, `toPage` em `common/http/pagination.ts`).
- Instante ISO UTC; dia civil `YYYY-MM-DD` no fuso da família; horário `HH:MM` (`common/http/schemas.ts`).
- Erro: só `AppError` (`common/errors`), com `code` da lista fechada `error-codes.ts`. O `ApiExceptionFilter` traduz
  validação, Prisma (P2002 → 409, P2025 → 404, P2003 → 422) e o resto para `{ statusCode, code, message, details? }`.
- Toda rota: `@ApiRoute({ summary, response, errors, status })`. Resposta = schema Zod com `.meta({ id })` + mapper `toXResponse`.
- Escopo: `familyScope(user)` / `childScope(user)` / `assertSameChild` (`common/auth/scope.ts`).
- "Hoje": `Clock` (injetável; `FixedClock` nos testes) + `familyToday(db, clock, familyId)`. Nada de `new Date()` em regra.
- Transação: `Tx` / `Db` e `lockChild(tx, familyId, childId)` para serializar saldo e escolhas (`common/db/tx.ts`).
- Ação de responsável: `recordAudit(tx, …)` na mesma transação. Repetir transição = 200 sem efeito.

## Login (como funciona)

- `@nestjs/authentication`: **toda rota é fechada por padrão** (guard global). Rota aberta leva `@Public()`.
- Cadastro, entrar e renovar devolvem **só os tokens**: `{ tokenType: 'Bearer', accessToken, expiresIn, refreshToken }`.
  Os dados do usuário vêm de uma segunda chamada, **`GET /auth/me`** (o "user info"). Nunca devolva o usuário junto do token.
- O JWT de acesso (15 min, `JWT_SECRET` com 32+ caracteres) leva só o identificador (`sub`) e o papel (`role`; a criança
  também `pairingId`). **Nada de nome, e-mail ou família no token**: `JwtAuth` recarrega o usuário do banco a cada requisição.
- Refresh token de 30 dias, de uso único e com rotação; reuso revoga a família inteira de tokens. Fica no Postgres
  (`PrismaRefreshTokenStore`).
- No controller: `@CurrentUser() user` (ou `@CurrentUser('familyId')`) e passe para o service, que filtra por ele.
- Entrar é `POST` com 200. Senha errada e e-mail inexistente respondem igual (401 `INVALID_CREDENTIALS`).
- Em teste, baixe o custo do hash: `overrideProvider(PasswordHasher).useValue(new PasswordHasher({ logN: 10 }))`
  (veja `test/helpers.ts`, que também tem `signUpFamily`, `childSession` e `deleteFamilies`).

## Papéis

- `AuthUser` = `GuardianUser` (`role: 'guardian'`) | `ChildUser` (`role: 'child'`, token do aparelho pareado).
- Sem `@Roles(...)`, a rota é **só de responsável** (`RolesInterceptor` global, 403 para a criança).
  Rota da criança: `@Roles('guardian', 'child')` e no service `childScope(user)` (ela só vê as linhas dela).
- Revogar o pareamento derruba o token da criança na requisição seguinte.

## Regras — inegociáveis

1. **Família é a fronteira de segurança.** Toda consulta filtra por `familyId` do usuário logado
   (direto ou via `childId → child.familyId`) **dentro do `where`**, nunca depois de carregar.
   Registro de outra família = 404. Cada feature nova tem teste que tenta ler dado de outra família.
2. **Pontos são um extrato imutável** (`PointEntry`). Saldo = soma de `amount`; nunca grave saldo.
   `refId` é único: aprovar duas vezes não credita em dobro (pegue o erro `P2002` e responda 409).
3. **Aprovar, devolver, trocar pontos e pedir ajuda são transações** (`prisma.$transaction`).
   Nada de chamada HTTP ou fila dentro da transação.
4. **Máquina de estados da ocorrência** segue o `docs/05-dominio.md`. Transição inválida = 409.
5. **Não punitivo** ([ADR-0010](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0010-gamificacao-nao-punitiva.md)): `try_again`
   e `missed` não tiram pontos. Mensagens de erro e textos em pt-BR, tom gentil.
6. **Enums e nomes iguais aos do front** (`@app/domain`): `scheduled`, `in_progress`, `guardian`…
7. **Controller fino:** valida (Zod), chama o service, devolve. Regra fica no service.
   Documente cada status de resposta (`@ApiOkResponse`, `@ApiConflictResponse`…).
8. **Segredos só no `.env`** (veja `.env.example`). Nunca versionar `.env` nem logar senha ou token.

## Comandos

```bash
pnpm install            # também gera o cliente do Prisma
cp .env.example .env
pnpm db:up              # Postgres no Docker
pnpm db:migrate         # aplica migrations (e cria uma nova se o schema mudou: --name <nome>)
pnpm db:seed            # Família Andrade (marina@exemplo.com / autonominhos123)
pnpm start:dev          # http://localhost:3333 · docs em /docs
pnpm new:module <nome> --resource <Resource> --model <PrismaModel>
pnpm openapi            # regrava openapi.json (commite quando o contrato mudar)
pnpm lint
pnpm test               # unitários
pnpm test:e2e           # e2e (precisa do banco de pé)
pnpm typecheck
pnpm build
```

Sem Docker: `npx prisma dev start autonominhos` (`--detach` para criar) sobe um Postgres local (PGlite).
Ponha a URL em `DATABASE_URL` e a da porta seguinte em `SHADOW_DATABASE_URL`, senão `migrate dev` falha
copiando o `template1`. O PGlite não aguenta conexões de vários processos: por isso o e2e roda um arquivo por vez
(`fileParallelism: false`). Se `migrate dev` reclamar de terminal não interativo, gere o SQL com
`npx prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma --script`
numa pasta nova de `prisma/migrations/` e aplique com `pnpm db:deploy`.

**Pronto = `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm test:e2e` passando**, `openapi.json` em dia e o
[checklist de módulo](docs/checklist-modulo.md) cumprido. O CI (`.github/workflows/ci.yml`) confere tudo isso.
Mudou o banco → migration nova no mesmo commit (nunca edite migration já aplicada).

## Documentação

Decisão de arquitetura nova → ADR no repositório do front (`docs/adr/`), não aqui.

## Commits

Mensagens em português, no imperativo, curtas (`Adiciona aprovação em lote`).
Não incluir linhas de coautoria nem menção a ferramentas de IA (`Co-Authored-By`, "Generated with" etc.).
