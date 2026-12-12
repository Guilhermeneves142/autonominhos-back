# Checklist de "módulo pronto"

Vale para todo módulo novo (convite e pareamento, aprovações, pontos, escola, notificações…).
O gabarito é `src/tasks`. O PR só entra com **todos** os itens marcados.

## Começar

```bash
pnpm new:module experiences --resource Experience --model Experience
```

Gera `src/<nome>/` (module, controller, service, schemas, responses, service.spec), `test/<nome>.e2e-spec.ts`
e registra o módulo no `AppModule`. Depois troque todos os `TODO(module)` (o CI falha se sobrar algum).

## Banco

- [ ] Mudou o schema → `pnpm db:migrate --name <nome>` e a migration vai **no mesmo commit**. Nunca edite migration aplicada.
- [ ] Tabela nova de negócio tem `family_id`; se for da criança, FK composta `(child_id, family_id)` → `children(id, family_id)`.
- [ ] Tabela que muda tem `created_at` e `updated_at` (`@default(now()) @updatedAt`); imutável, só `created_at`.
- [ ] Dia civil em `@db.Date` (fuso da família), instante em `@db.Timestamptz`, horário em texto `HH:MM`.
- [ ] Apagar é físico, salvo se o histórico depender da linha (aí `archived_at`, ADR-0020).
- [ ] Regra que o Prisma não modela (CHECK, trigger) vai em SQL escrito à mão na migration.

## API (ADR-0019)

- [ ] Tudo em inglês no código (nomes, rotas, campos, enums, códigos de erro, comentários, nomes de teste). Só mensagens para o usuário ficam em pt-BR.
- [ ] Rota plural, kebab-case (`/choice-groups`). Ação = `POST /<resource>/:id/<verb>` com `status: 200` (`/occurrences/:id/start`).
- [ ] Campos (JSON e query) em inglês camelCase com os nomes do `@app/domain`; enums com os valores do domain.
- [ ] Toda rota tem `@ApiRoute({ summary, response, errors })`, com os status que ela pode devolver.
- [ ] Entrada validada com Zod (`@Body({ schema })`, `@Query({ schema })`, `@Param('id', idParam)`), schemas com `.meta({ id })`.
- [ ] Resposta sai **sempre** pelo mapper (`toXResponse`), nunca a linha do Prisma. Datas: `toISOString()` / `fromDbDate()`.
- [ ] Lista devolve `{ items }`; lista que cresce sem limite é paginada (`pageQuerySchema`, `toPage`, `{ items, nextCursor }`).
- [ ] Erro só com `AppError` (código da lista em `src/common/errors/error-codes.ts`, mensagem gentil em pt-BR).
      Código novo → acrescente lá, com comentário.
- [ ] Ação que pode chegar duas vezes é idempotente: transição repetida = 200 sem efeito;
      ação sem identidade natural (troca, bônus) usa `@IdempotencyKey()`.
- [ ] Papel: sem `@Roles`, só responsável. Rota da criança declara `@Roles(...)` e o service usa `childScope`/`assertSameChild`.

## Regras

- [ ] Escopo `...familyScope(user)` ou `...childScope(user)` **dentro do `where`**; outra família = 404.
- [ ] Referência a id no corpo (criança, habilidade…) checada na família: FK composta (P2003 → 422) ou consulta.
- [ ] Escrita que envolve mais de uma tabela é `prisma.$transaction(async (tx) => …)`, só com `tx` lá dentro, sem HTTP.
- [ ] Ação de responsável grava `recordAudit(tx, …)` na mesma transação.
- [ ] Pontos só pelo `LedgerService` (nunca `pointEntry.create` direto); `refId` único.
- [ ] "Hoje" e horários pelo `Clock` + `familyToday()`; nada de `new Date()` em regra de negócio.
- [ ] Não punitivo: nada tira ponto nem "quebra sequência"; textos sem culpa.

## Testes

- [ ] Unitário do service (Prisma falso) para cada regra de negócio.
- [ ] e2e de cada rota com o caminho feliz e o erro principal, conferindo o `code`.
- [ ] e2e de **isolamento entre famílias**: listar, ler, alterar e apagar de outra família = 404 e nada muda.
- [ ] Rota da criança: e2e com `childSession()` (a criança não vê dados do irmão nem rotas de responsável).

## Contrato e entrega

- [ ] `pnpm openapi` rodado e `openapi.json` commitado (o CI falha se estiver desatualizado).
- [ ] Mudou o contrato → `API_VERSION` em `src/app.setup.ts` (minor ao acrescentar, major ao quebrar) e aviso ao front.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm test:e2e` passando.
- [ ] Decisão de arquitetura nova → ADR no autonominhos-front.
