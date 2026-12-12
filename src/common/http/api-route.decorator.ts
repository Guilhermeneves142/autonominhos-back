import { applyDecorators, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import type { z } from 'zod';
import { errorResponseSchema } from '../errors/error-response.js';

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422;

const ERROR_TEXT: Record<ErrorStatus, string> = {
  400: 'Data outside the expected format (VALIDATION, with `details`)',
  401: 'Not signed in, or the session expired',
  403: "The user's role does not allow this route",
  404: 'Does not exist, or belongs to another family',
  409: 'Conflicts with the current state',
  422: 'A business rule prevented the action',
};

export interface ApiRouteOptions {
  /** One sentence: it shows up in /docs and in the front end's generated type. */
  summary: string;
  description?: string;
  /** Success status. Default: 200 (201 on @Post without `status`). 204 = no body. */
  status?: 200 | 201 | 204;
  /** Zod schema of the success response (required, except for 204). */
  response?: z.ZodType;
  /** Possible errors besides 401 (which is added on its own, unless `public`). */
  errors?: ErrorStatus[];
  /** Open route (@Public()): does not document 401. */
  public?: boolean;
}

/**
 * Standard documentation of a route (ADR-0019). Use it on EVERY route, instead of loose
 * @ApiOperation/@ApiOkResponse/@HttpCode:
 *
 *   @Post(':id/start')
 *   @ApiRoute({ summary: 'Child starts the task', status: 200, response: occurrenceResponseSchema, errors: [404, 409] })
 *
 * The given status also becomes the route's @HttpCode.
 */
export function ApiRoute(options: ApiRouteOptions): MethodDecorator {
  const decorators: (MethodDecorator | ClassDecorator)[] = [
    ApiOperation({
      summary: options.summary,
      description: options.description,
    }),
  ];
  const status = options.status ?? 200;
  if (options.status) decorators.push(HttpCode(options.status));

  if (status === 204) {
    decorators.push(
      ApiResponse({ status: 204, description: 'Done (no body)' }),
    );
  } else {
    if (!options.response)
      throw new Error(
        `ApiRoute("${options.summary}"): provide the response schema`,
      );
    decorators.push(
      ApiResponse({
        status,
        description: 'Success',
        standardSchema: options.response,
      }),
    );
  }

  const errors = new Set<ErrorStatus>(options.errors ?? []);
  if (!options.public) errors.add(401);
  for (const code of [...errors].sort((x, y) => x - y)) {
    decorators.push(
      ApiResponse({
        status: code,
        description: ERROR_TEXT[code],
        standardSchema: errorResponseSchema,
      }),
    );
  }
  return applyDecorators(...decorators) as MethodDecorator;
}
