#!/usr/bin/env node
// Cria um módulo a partir de templates/modulo/ e registra no AppModule.
//
//   pnpm novo:modulo experiencias --recurso Experiencia --modelo Experience
//
//   <nome>     rota e pasta: pt-BR, plural, kebab-case ("experiencias", "eventos-escolares")
//   --recurso  nome do recurso no singular, PascalCase, pt-BR ("Experiencia"): tipos e schemas
//   --modelo   model do Prisma, PascalCase ("Experience")
//
// Depois: procure `TODO(modulo)` nos arquivos gerados e siga docs/checklist-modulo.md.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { recurso: { type: 'string' }, modelo: { type: 'string' } },
});
const [nome] = positionals;

function fail(message) {
  console.error(
    `\n✗ ${message}\n\nUso: pnpm novo:modulo <nome> --recurso <Recurso> --modelo <ModeloPrisma>\n`,
  );
  process.exit(1);
}

if (!nome || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(nome))
  fail('Informe o nome em kebab-case (ex.: experiencias).');
if (!values.recurso || !/^[A-Z][A-Za-z0-9]*$/.test(values.recurso))
  fail('Informe --recurso em PascalCase (ex.: Experiencia).');
if (!values.modelo || !/^[A-Z][A-Za-z0-9]*$/.test(values.modelo))
  fail('Informe --modelo com o model do Prisma (ex.: Experience).');

const schema = readFileSync('prisma/schema.prisma', 'utf8');
if (!new RegExp(`^model ${values.modelo} \\{`, 'm').test(schema))
  fail(`O model ${values.modelo} não existe em prisma/schema.prisma.`);

const pascal = nome
  .split('-')
  .map((p) => p[0].toUpperCase() + p.slice(1))
  .join('');
const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);
const tokens = {
  __Nome__: pascal,
  __nome__: nome,
  __Recurso__: values.recurso,
  __recurso__: lowerFirst(values.recurso),
  __Modelo__: values.modelo,
  __modelo__: lowerFirst(values.modelo),
};
const fill = (text) =>
  Object.entries(tokens).reduce((out, [k, v]) => out.replaceAll(k, v), text);

const dir = join('src', nome);
if (existsSync(dir)) fail(`A pasta ${dir} já existe.`);
mkdirSync(dir);

const created = [];
for (const file of readdirSync('templates/modulo').filter((f) =>
  f.endsWith('.tpl'),
)) {
  const target = fill(file.replace(/\.tpl$/, ''));
  const path = target.endsWith('.e2e-spec.ts')
    ? join('test', target)
    : join(dir, target);
  writeFileSync(
    path,
    fill(readFileSync(join('templates/modulo', file), 'utf8')),
  );
  created.push(path);
}

// Registra no AppModule, antes do HealthModule.
const appModulePath = 'src/app.module.ts';
let appModule = readFileSync(appModulePath, 'utf8');
appModule = appModule.replace(
  "import { HealthModule } from './health/health.module.js';",
  `import { HealthModule } from './health/health.module.js';\nimport { ${pascal}Module } from './${nome}/${nome}.module.js';`,
);
appModule = appModule.replace(
  /(\n\s+)HealthModule,/,
  `$1${pascal}Module,$1HealthModule,`,
);
writeFileSync(appModulePath, appModule);

console.log(
  `\n✓ Módulo ${pascal} criado:\n${created.map((f) => `  ${f}`).join('\n')}\n  (registrado em ${appModulePath})\n`,
);
console.log('Próximos passos:');
console.log(
  '  1. Troque os TODO(modulo) (campos reais, mensagens, resumo da auditoria).',
);
console.log(
  '  2. Rode pnpm typecheck e pnpm test; siga docs/checklist-modulo.md.\n',
);
