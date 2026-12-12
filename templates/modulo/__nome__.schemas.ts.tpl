import { z } from 'zod';
import { atLeastOneField } from '../common/http/schemas.js';

// Entrada (corpo, query). Campos em inglês camelCase com os nomes do @app/domain;
// mensagens em pt-BR. `.meta({ id })` dá nome ao tipo no OpenAPI (e no front).

// TODO(modulo): troque `title` pelos campos reais.
const fields = z.object({
  title: z.string().trim().min(1, 'Dê um nome').max(80),
});

export const create__Recurso__Schema = fields.meta({ id: 'Criar__Recurso__' });
export type Create__Recurso__Input = z.infer<typeof create__Recurso__Schema>;

export const update__Recurso__Schema = atLeastOneField(fields).meta({ id: 'Alterar__Recurso__' });
export type Update__Recurso__Input = z.infer<typeof update__Recurso__Schema>;
