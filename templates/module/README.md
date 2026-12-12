# Template de módulo

Usado por `pnpm new:module <name> --resource <Resource> --model <PrismaModel>` (scripts/new-module.mjs).
Os arquivos `.tpl` ficam fora do `tsconfig` (não compilam até o gerador trocar os marcadores):

| Marcador | Exemplo |
|---|---|
| `__name__` | `experiences` (rota e pasta) |
| `__Name__` | `Experiences` (classes) |
| `__Resource__` / `__resource__` | `Experience` / `experience` (tipos, schemas, mapper) |
| `__Model__` / `__model__` | `Experience` / `experience` (model e delegate do Prisma) |

Mudou o padrão (no `src/tasks`, o gabarito)? Atualize o template no mesmo PR.
Checklist: [docs/checklist-modulo.md](../../docs/checklist-modulo.md).
