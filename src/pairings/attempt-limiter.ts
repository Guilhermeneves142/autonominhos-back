import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { Clock } from '../common/time/clock.js';

export const MAX_FAILURES = 10;
export const WINDOW_MS = 10 * 60_000;

/**
 * Freia quem tenta adivinhar o código: são só 6 dígitos numa rota aberta.
 * Conta os erros por endereço, em memória: com mais de uma instância da API, cada uma conta a sua parte.
 */
@Injectable()
export class AttemptLimiter {
  private readonly failures = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(private readonly clock: Clock) {}

  assertAllowed(key: string): void {
    this.forgetExpired();
    if ((this.failures.get(key)?.count ?? 0) >= MAX_FAILURES) {
      throw new AppError(
        'TOO_MANY_REQUESTS',
        'Foram muitas tentativas. Espere alguns minutos e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  recordFailure(key: string): void {
    const entry = this.failures.get(key);
    if (entry) entry.count++;
    else
      this.failures.set(key, {
        count: 1,
        resetAt: this.clock.now().getTime() + WINDOW_MS,
      });
  }

  private forgetExpired(): void {
    const now = this.clock.now().getTime();
    for (const [key, entry] of this.failures) {
      if (entry.resetAt <= now) this.failures.delete(key);
    }
  }
}
