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
pnpm start:dev      # http://localhost:3333
```

- Saúde: http://localhost:3333/health
- Documentação da API (OpenAPI): http://localhost:3333/docs · JSON em `/docs-json`

## Rotas

Tudo exige `Authorization: Bearer <token>`, exceto o que está marcado como aberto. Contrato completo em `/docs`.

| Rota | O que faz |
|---|---|
| `GET /health` (aberta) | API e banco respondendo |
| `POST /auth/cadastro` (aberta) | Cria a família e o primeiro responsável; devolve a sessão |
| `POST /auth/entrar` (aberta) | Login por e-mail e senha; devolve `user` e `tokens` |
| `POST /auth/renovar` (aberta) | Troca o refresh token por um par novo (uso único) |
| `POST /auth/sair` (aberta) | Encerra a sessão do aparelho |
| `GET /auth/eu` | Responsável logado |
| `GET /familia` | Família com responsáveis e crianças |
| `GET/POST /criancas`, `GET/PATCH/DELETE /criancas/:id` | Crianças da família (de outra família: 404) |

## Banco

O modelo está em [`prisma/schema.prisma`](prisma/schema.prisma) e segue o
[modelo de domínio](https://github.com/Guilhermeneves142/autonominhos-front/blob/main/docs/05-dominio.md): famílias, responsáveis, crianças e preferências,
modelos e ocorrências de tarefa, aprovações, pedidos de ajuda, extrato de pontos, experiências e
trocas, agenda escolar e notificações.

```bash
pnpm db:migrate --name <nome>   # nova migration depois de mudar o schema
pnpm db:studio                  # navegar nos dados
pnpm db:reset                   # recria o banco local do zero
```

## Testes

```bash
pnpm test        # unitários (Vitest)
pnpm test:e2e    # e2e contra o Postgres local
pnpm lint        # oxlint
```
