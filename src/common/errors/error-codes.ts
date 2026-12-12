/**
 * API error codes: a CLOSED list, published as an enum in OpenAPI (the front end does a typed `switch`).
 * Need a new code? Add it here (with a comment) in the same PR as the module.
 */
export const ERROR_CODES = [
  // ----- generic (the filter uses them when nobody picked another) -----
  /** 400: body, query or parameter outside the schema. `details` lists the fields. */
  'VALIDATION',
  /** 401: no token, expired or invalid token. */
  'UNAUTHENTICATED',
  /** 403: logged in, but the role does not allow it (e.g. a child token on a guardian route). */
  'FORBIDDEN',
  /** 404: does not exist, or belongs to another family (the API does not tell them apart). */
  'NOT_FOUND',
  /** 409: conflict with the current state. */
  'CONFLICT',
  /** 409: uniqueness violation (P2002). */
  'ALREADY_EXISTS',
  /** 422: an id in the body does not exist in this family (P2003 or a service check). */
  'INVALID_REFERENCE',
  /** 422: business rule with valid input. Prefer a specific code below. */
  'BUSINESS_RULE',
  /** 413 */
  'PAYLOAD_TOO_LARGE',
  /** 429 */
  'TOO_MANY_REQUESTS',
  /** 500 */
  'INTERNAL_ERROR',
  /** 503 */
  'SERVICE_UNAVAILABLE',

  // ----- auth -----
  /** 401: wrong e-mail or password (same answer for both cases). */
  'INVALID_CREDENTIALS',

  // ----- tasks -----
  /** 409: the occurrence does not accept this action in its current state (state machine). */
  'INVALID_TRANSITION',
  /** 422: another option was already chosen in the "Eu escolho" block today (R6). */
  'CHOICE_ALREADY_MADE',
  /** 422: child action outside the day (an occurrence from a day other than today). */
  'NOT_TODAY',

  // ----- points (the module 3 dev fills this in) -----
  /** 422: balance lower than the cost (R2). */
  'INSUFFICIENT_BALANCE',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
