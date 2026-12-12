/**
 * Who is calling the API (ADR-0005 and ADR-0019). Loaded from the database on every request.
 *
 * - `guardian`: an adult with e-mail and password.
 * - `child`: a paired device. The token only reaches routes marked with
 *   `@Roles('child')` and only that child's data.
 *
 * In controllers: `@CurrentUser() user: AuthUser` (or `@CurrentUser('familyId')`).
 * Pass the whole `user` to the service when the route accepts both roles.
 */
export type Role = 'guardian' | 'child';

export interface GuardianUser {
  role: 'guardian';
  id: string;
  familyId: string;
  email: string;
  name: string;
}

export interface ChildUser {
  role: 'child';
  /** Same as `childId`: the token's `sub` is the child. */
  id: string;
  childId: string;
  familyId: string;
  name: string;
  /** Pairing that issued the token: revoking the pairing ends the session. */
  pairingId: string;
}

export type AuthUser = GuardianUser | ChildUser;

/** Custom claims that go in the access JWT (and carry over to the refresh token). */
export interface AppClaims {
  role?: Role;
  pairingId?: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
