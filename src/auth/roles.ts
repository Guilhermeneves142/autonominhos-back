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
 * Roles accepted by the route (or controller). Without the decorator, only `guardian`:
 * a child only reaches what is opened on purpose.
 *
 *   @Roles('guardian', 'child')   // both
 *   @Roles('child')               // only the child's device
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Checks the role after authentication. It is an interceptor (not a guard) on
 * purpose: interceptors run after ALL guards, so the user is already
 * resolved whatever the module order. @Public() routes pass.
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
        ) ?? ['guardian'];
        if (!allowed.includes(user.role)) {
          throw AppError.forbidden(
            user.role === 'child'
              ? 'Essa parte é só para os responsáveis.'
              : 'Essa parte é só para o aparelho da criança.',
          );
        }
      }
    }
    return next.handle();
  }
}
