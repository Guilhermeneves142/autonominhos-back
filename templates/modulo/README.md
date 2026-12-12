# Template de módulo

Usado por `pnpm novo:modulo <nome> --recurso <Recurso> --modelo <ModeloPrisma>` (scripts/novo-modulo.mjs).
Os arquivos `.tpl` ficam fora do `tsconfig` (não compilam até o gerador trocar os marcadores):

| Marcador | Exemplo |
|---|---|
| `__nome__` | `experiencias` (rota e pasta) |
| `__Nome__` | `Experiencias` (classes) |
| `__Recurso__` / `__recurso__` | `Experiencia` / `experiencia` (tipos, schemas, mapper) |
| `__Modelo__` / `__modelo__` | `Experience` / `experience` (model e delegate do Prisma) |

Mudou o padrão (no `src/tarefas`, o gabarito)? Atualize o template no mesmo PR.
Checklist: [docs/checklist-modulo.md](../../docs/checklist-modulo.md).
