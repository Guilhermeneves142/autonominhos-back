/**
 * Quem está chamando a API (ADR-0005 e ADR-0019). Carregado do banco a cada requisição.
 *
 * - `guardian`: adulto com e-mail e senha.
 * - `child`: aparelho pareado. O token só alcança as rotas marcadas com
 *   `@Roles('child')` e só os dados daquela criança.
 *
 * Nos controllers: `@CurrentUser() user: AuthUser` (ou `@CurrentUser('familyId')`).
 * Passe o `user` inteiro para o service quando a rota aceita os dois papéis.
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
  /** Igual a `childId`: o `sub` do token é a criança. */
  id: string;
  childId: string;
  familyId: string;
  name: string;
  /** Pareamento que emitiu o token: revogar o pareamento derruba a sessão. */
  pairingId: string;
}

export type AuthUser = GuardianUser | ChildUser;

/** Claims próprias que vão no JWT de acesso (e seguem no refresh). */
export interface AppClaims {
  role?: Role;
  pairingId?: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
