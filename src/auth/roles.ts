import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Observable } from 'rxjs';
import { AppError } from '../common/errors/app-error.js';
import type { AuthUser, Role } from './auth.types.js';

const ROLES_KEY = 'autonominhos:roles';

/**
 * Papéis aceitos pela rota (ou pelo controller). Sem o decorator, só `responsavel`:
 * a criança só alcança o que for liberado de propósito.
 *
 *   @Roles('responsavel', 'crianca')   // os dois
 *   @Roles('crianca')                  // só o aparelho da criança
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Confere o papel depois da autenticação. É um interceptor (e não um guard) de
 * propósito: interceptores rodam depois de TODOS os guards, então o usuário já
 * está resolvido, qualquer que seja a ordem dos módulos. Rota @Public() passa.
 */
@Injectable()
export class RolesInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const user = context
        .switchToHttp()
        .getRequest<{ user?: AuthUser | null }>().user;
      if (user) {
        const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
          ROLES_KEY,
          [context.getHandler(), context.getClass()],
        ) ?? ['responsavel'];
        if (!allowed.includes(user.role)) {
          throw AppError.forbidden(
            user.role === 'crianca'
              ? 'Essa parte é só para os responsáveis.'
              : 'Essa parte é só para o aparelho da criança.',
          );
        }
      }
    }
    return next.handle();
  }
}
