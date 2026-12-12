import { Injectable } from '@nestjs/common';

/**
 * Relógio injetável: nunca chame `new Date()` em regra de negócio.
 * Nos testes: `.overrideProvider(Clock).useValue(new FixedClock('2026-12-09T15:00:00Z'))`.
 */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}

export class FixedClock extends Clock {
  private current: Date;

  constructor(iso: string) {
    super();
    this.current = new Date(iso);
  }

  override now(): Date {
    return new Date(this.current);
  }

  set(iso: string): void {
    this.current = new Date(iso);
  }
}
