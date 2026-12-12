import { z } from 'zod';
import { atLeastOneField } from '../common/http/schemas.js';

// Input (body, query). Fields in English camelCase with the @app/domain names;
// messages in pt-BR. `.meta({ id })` names the type in OpenAPI (and in the front end).

// TODO(module): replace `title` with the real fields.
const fields = z.object({
  title: z.string().trim().min(1, 'Dê um nome').max(80),
});

export const create__Resource__Schema = fields.meta({ id: 'Criar__Recurso__' });
export type Create__Resource__Input = z.infer<typeof create__Resource__Schema>;

export const update__Resource__Schema = atLeastOneField(fields).meta({ id: 'Alterar__Recurso__' });
export type Update__Resource__Input = z.infer<typeof update__Resource__Schema>;
