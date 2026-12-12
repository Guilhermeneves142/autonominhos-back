#!/usr/bin/env node
// Creates a module from templates/module/ and registers it in the AppModule.
//
//   pnpm new:module experiences --resource Experience --model Experience
//
//   <name>      route and folder: English, plural, kebab-case ("experiences", "school-events")
//   --resource  the resource name, singular, PascalCase ("Experience"): types and schemas
//   --model     Prisma model, PascalCase ("Experience")
//
// Afterwards: search for `TODO(module)` in the generated files and follow docs/checklist-modulo.md.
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
  options: { resource: { type: 'string' }, model: { type: 'string' } },
});
const [name] = positionals;

function fail(message) {
  console.error(
    `\n✗ ${message}\n\nUsage: pnpm new:module <name> --resource <Resource> --model <PrismaModel>\n`,
  );
  process.exit(1);
}

if (!name || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name))
  fail('Give the name in kebab-case (e.g. experiences).');
if (!values.resource || !/^[A-Z][A-Za-z0-9]*$/.test(values.resource))
  fail('Give --resource in PascalCase (e.g. Experience).');
if (!values.model || !/^[A-Z][A-Za-z0-9]*$/.test(values.model))
  fail('Give --model with the Prisma model (e.g. Experience).');

const schema = readFileSync('prisma/schema.prisma', 'utf8');
if (!new RegExp(`^model ${values.model} \\{`, 'm').test(schema))
  fail(`The model ${values.model} does not exist in prisma/schema.prisma.`);

const pascal = name
  .split('-')
  .map((p) => p[0].toUpperCase() + p.slice(1))
  .join('');
const lowerFirst = (s) => s[0].toLowerCase() + s.slice(1);
const tokens = {
  __Name__: pascal,
  __name__: name,
  __Resource__: values.resource,
  __resource__: lowerFirst(values.resource),
  __Model__: values.model,
  __model__: lowerFirst(values.model),
};
const fill = (text) =>
  Object.entries(tokens).reduce((out, [k, v]) => out.replaceAll(k, v), text);

const dir = join('src', name);
if (existsSync(dir)) fail(`The folder ${dir} already exists.`);
mkdirSync(dir);

const created = [];
for (const file of readdirSync('templates/module').filter((f) =>
  f.endsWith('.tpl'),
)) {
  const target = fill(file.replace(/\.tpl$/, ''));
  const path = target.endsWith('.e2e-spec.ts')
    ? join('test', target)
    : join(dir, target);
  writeFileSync(
    path,
    fill(readFileSync(join('templates/module', file), 'utf8')),
  );
  created.push(path);
}

// Registers it in the AppModule, before the HealthModule.
const appModulePath = 'src/app.module.ts';
let appModule = readFileSync(appModulePath, 'utf8');
appModule = appModule.replace(
  "import { HealthModule } from './health/health.module.js';",
  `import { HealthModule } from './health/health.module.js';\nimport { ${pascal}Module } from './${name}/${name}.module.js';`,
);
appModule = appModule.replace(
  /(\n\s+)HealthModule,/,
  `$1${pascal}Module,$1HealthModule,`,
);
writeFileSync(appModulePath, appModule);

console.log(
  `\n✓ Module ${pascal} created:\n${created.map((f) => `  ${f}`).join('\n')}\n  (registered in ${appModulePath})\n`,
);
console.log('Next steps:');
console.log(
  '  1. Replace the TODO(module) markers (real fields, messages, audit summary).',
);
console.log(
  '  2. Run pnpm typecheck and pnpm test; follow docs/checklist-modulo.md.\n',
);
