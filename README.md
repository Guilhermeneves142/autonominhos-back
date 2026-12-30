# Autonominhos — back

API do Autonominhos (Hackathon FIAP Fase 5 · Parenting Tools) em **NestJS 12 + PostgreSQL**
com Prisma. Decisão na [ADR-0018](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0018-backend-nestjs-postgresql.md).

| Repositório | Conteúdo |
|---|---|
| [autonominhos-front](https://github.com/Guilhermeneves142/autonominhos-front) | Web (Next.js), Mobile (Expo) e **toda a documentação** (domínio, ADRs, design system) |
| **autonominhos-back** (este) | API, esquema do banco e migrations |

Vai trabalhar aqui? Comece pelo [CLAUDE.md](CLAUDE.md) (regras do projeto e instruções para o Claude Code).

## Rodar

Precisa de Node 24, pnpm e Docker.

```bash
pnpm install
cp .env.example .env
pnpm db:up          # Postgres 18 em localhost:5432
pnpm db:migrate     # cria as tabelas
pnpm db:seed        # Família Andrade de exemplo (opcional, refaz do zero a cada vez)
pnpm start:dev      # http://localhost:3333
```

Sem Docker: `npx prisma dev start autonominhos` (ou `--detach` na primeira vez) e copie as URLs para
`DATABASE_URL` e `SHADOW_DATABASE_URL` (veja `.env.example`).

**Seed:** `marina@exemplo.com` e `rafael@exemplo.com`, senha `autonominhos123`, PIN do adulto `1234`.
São as mesmas crianças (Lia, Theo, Bia), tarefas, experiências e avisos dos dados de exemplo do front,
com a semana atual já em andamento e tarefas esperando confirmação. Só para desenvolvimento.

- Saúde: http://localhost:3333/health
- Documentação da API (OpenAPI): http://localhost:3333/docs · JSON em `/docs-json`

## Rotas

Tudo exige `Authorization: Bearer <token>`, exceto o que está marcado como aberto. Contrato completo em `/docs`
e no [`openapi.json`](openapi.json) (versionado; o front gera os tipos dele). Convenções na
[ADR-0019](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0019-convencoes-da-api.md).
"Criança" = token do aparelho pareado; sem a marca, a rota é só de responsável.

| Rota | O que faz |
|---|---|
| `GET /health` (aberta) | API e banco respondendo |
| `POST /auth/sign-up` (aberta) | Cria a família e o primeiro responsável; devolve só os tokens |
| `POST /auth/sign-in` (aberta) | Login por e-mail e senha; devolve só os tokens (`tokenType`, `accessToken`, `expiresIn`, `refreshToken`) |
| `POST /auth/refresh` (aberta) | Troca o refresh token por um par novo (uso único) |
| `POST /auth/sign-out` (aberta) | Encerra a sessão do aparelho |
| `GET /auth/me` (também criança) | Dados de quem está logado (`role`: `guardian` ou `child`): chame depois de entrar |
| `GET/PATCH /family` | Família com responsáveis e crianças; muda nome e fuso |
| `GET /family/history` | Quem fez o quê na família (paginado) |
| `GET/POST /children`, `GET/PATCH/DELETE /children/:id` (GET de uma também criança) | Crianças da família; a criança só lê a própria ficha |
| `GET/POST /invites`, `DELETE /invites/:id` | Convites pendentes de outro responsável; criar devolve o token do link uma única vez (vale 7 dias) |
| `POST /invites/lookup`, `POST /invites/accept` (abertas) | Prévia do convite; aceitar cria a conta na família e devolve os tokens |
| `GET/POST /device-pairings`, `DELETE /device-pairings/:id` | Aparelhos das crianças; gera o código de 6 dígitos (10 min) e desconecta |
| `POST /device-pairings/claim` (aberta) | O aparelho troca o código pela sessão da criança; 10 erros em 10 min = 429 |
| `GET/POST /tasks`, `GET/PATCH/DELETE /tasks/:id` | Modelos de tarefa (apagar = arquivar) |
| `GET/POST /choice-groups`, `PATCH/DELETE /choice-groups/:id` | Blocos "Eu escolho" (R6) |
| `GET/PATCH /children/:childId/preferences` (GET também criança) | Preferências de acessibilidade da criança (A01–A05); só o responsável altera |
| `GET/PATCH /me/preferences` | Preferências do próprio responsável |
| `GET /children/:childId/agenda` (também criança) | Ocorrências de um intervalo (`from`, `to`, máx. 31 dias) |
| `GET/PATCH /occurrences/:id` (também criança) | Uma ocorrência; marcar passos e ordem |
| `POST /occurrences/:id/{start,pause,resume,finish,try-again}` (também criança) | Máquina de estados |
| `GET /approvals/pending` | Fila de confirmação: tudo o que a família enviou e espera resposta |
| `POST /approvals` | Aprova uma ou várias (`occurrenceIds`, até 50) e credita os pontos; tudo ou nada, repetir não credita de novo |
| `POST /occurrences/:id/send-back` | Devolve com um recado (`note`); nunca tira pontos |
| `GET /approvals` | Histórico de quem aprovou ou devolveu (paginado) |
| `POST /occurrences/:id/help` (também criança), `GET /help-requests` (também criança), `POST /help-requests/:id/acknowledge` | "Preciso de ajuda" (C07): a criança avisa, o responsável responde "estou indo". `open=true` traz só os sem resposta |
| `GET /children/:childId/points` e `/points/entries` (também criança) | Saldo (soma do extrato) e extrato paginado |
| `POST /children/:childId/points/bonuses` | Pontos extras com motivo (header `Idempotency-Key`) |
| `GET /experiences` (também criança), `POST /experiences`, `PATCH/DELETE /experiences/:id` | Loja (P04). Definir `cost` numa sugestão libera a ideia; apagar = tirar da loja |
| `POST /children/:childId/experience-suggestions` (também criança) | A criança sugere uma experiência |
| `POST /children/:childId/redemptions`, `GET /redemptions` (também criança), `POST /redemptions/:id/fulfill` | Troca de pontos (header `Idempotency-Key`), lista e "já aconteceu" |
| `GET /children/:childId/week` (também criança) | Painel da semana: tarefas por dia, habilidades praticadas e onde a criança precisou de apoio |
| `GET /children/:childId/progress` (também criança) | XP e nível de cada habilidade, e conquistas |
| `GET /school-events` (também criança), `GET /school-events/:id` (também criança) | Agenda escolar (`childId`, `from`, `to`; padrão 31 dias, máx. 62) |
| `POST /school-events`, `PATCH/DELETE /school-events/:id` | Compromissos manuais (os da FIAP School são só leitura) |
| `POST /school-events/sync` | Importa a agenda da FIAP School (simulada); repetir não duplica |
| `GET /notifications`, `GET /notifications/unread-count` | Avisos do responsável logado (paginado) e quantos faltam ler |
| `POST /notifications/:id/read`, `POST /notifications/read-all` | Marca como lido |
| `GET /notifications/preferences`, `PATCH /notifications/preferences` | Quais avisos o responsável quer: resumo, ajuda, escola e tarefa enviada (padrão: todos ligados) |
| `GET /agent/settings`, `PUT` e `DELETE /agent/settings/api-key`, `GET /agent/credentials` | Chave da Anthropic da família, cifrada no banco (AES-256-GCM, chave derivada de `SECRETS_KEY` ou do `JWT_SECRET`). A tela só vê os 4 últimos caracteres; o servidor do agente busca a chave inteira com o token do responsável |

Erros sempre como `{ statusCode, code, message, details? }`, com `code` de uma lista fechada e `message` em pt-BR.
Registro de outra família responde 404.

## Banco

O modelo está em [`prisma/schema.prisma`](prisma/schema.prisma) e segue o
[modelo de domínio](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/05-dominio.md): famílias, responsáveis, crianças e preferências,
modelos e ocorrências de tarefa, aprovações, pedidos de ajuda, extrato de pontos, experiências e
trocas, agenda escolar e notificações.

```bash
pnpm db:migrate --name <nome>   # nova migration depois de mudar o schema (vai no mesmo commit)
pnpm db:studio                  # navegar nos dados
pnpm db:reset                   # recria o banco local do zero
```

Detalhes do modelo (família em toda tabela, fuso, ocorrências sob demanda, soft delete) na
[ADR-0020](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/adr/0020-modelo-de-dados.md).

## Módulo novo

```bash
pnpm new:module experiences --resource Experience --model Experience
```

Gera controller, service, schemas, respostas e testes no padrão do `src/tasks` (o gabarito).
Siga o [checklist de módulo pronto](docs/checklist-modulo.md).

## Testes e CI

```bash
pnpm lint        # oxlint
pnpm typecheck
pnpm test        # unitários (Vitest)
pnpm test:e2e    # e2e contra o Postgres local (um arquivo por vez)
pnpm openapi     # regrava o openapi.json (commite junto quando o contrato mudar)
```

O CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) roda tudo isso com um Postgres 18, aplica as
migrations, confere que o schema bate com elas e que o `openapi.json` está em dia.
