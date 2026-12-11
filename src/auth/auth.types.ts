/**
 * Quem está chamando a API (ADR-0005 e ADR-0019). Carregado do banco a cada requisição.
 *
 * - `responsavel`: adulto com e-mail e senha.
 * - `crianca`: aparelho pareado. O token só alcança as rotas marcadas com
 *   `@Roles('crianca')` e só os dados daquela criança.
 *
 * Nos controllers: `@CurrentUser() user: AuthUser` (ou `@CurrentUser('familyId')`).
 * Passe o `user` inteiro para o service quando a rota aceita os dois papéis.
 */
export type Role = 'responsavel' | 'crianca';

export interface GuardianUser {
  role: 'responsavel';
  id: string;
  familyId: string;
  email: string;
  name: string;
}

export interface ChildUser {
  role: 'crianca';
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
