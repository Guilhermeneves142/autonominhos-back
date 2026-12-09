/** Usuário autenticado: um responsável, carregado do banco a cada requisição. */
export interface AuthUser {
  id: string;
  familyId: string;
  email: string;
  displayName: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
