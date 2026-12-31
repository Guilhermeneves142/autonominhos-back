import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../common/errors/app-error.js';
import { Clock } from '../common/time/clock.js';

export const MAX_FAILURES = 10;
export const WINDOW_MS = 10 * 60_000;

/**
 * Freia quem tenta adivinhar o código: são só 6 dígitos numa rota aberta.
 * Conta por endereço, em memória: com mais de uma instância da API, cada uma conta a sua parte.
 *
 * A tentativa conta ANTES de conferir o código, e o acerto devolve. Contar só depois do erro
 * deixaria passar uma rajada de pedidos simultâneos, todos com o contador ainda baixo.
 */
@Injectable()
export class AttemptLimiter {
  private readonly attempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(private readonly clock: Clock) {}

  /** Conta uma tentativa ou recusa com 429. */
  take(key: string): void {
    this.forgetExpired();
    const entry = this.attempts.get(key);
    if (entry && entry.count >= MAX_FAILURES) {
      throw new AppError(
        'TOO_MANY_REQUESTS',
        'Foram muitas tentativas. Espere alguns minutos e tente de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (entry) entry.count++;
    else
      this.attempts.set(key, {
        count: 1,
        resetAt: this.clock.now().getTime() + WINDOW_MS,
      });
  }

  /** O código estava certo: a tentativa não conta como erro. */
  giveBack(key: string): void {
    const entry = this.attempts.get(key);
    if (entry && entry.count > 0) entry.count--;
  }

  private forgetExpired(): void {
    const now = this.clock.now().getTime();
    for (const [key, entry] of this.attempts) {
      if (entry.resetAt <= now) this.attempts.delete(key);
    }
  }
}
