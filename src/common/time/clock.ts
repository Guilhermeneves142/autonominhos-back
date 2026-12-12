import { Injectable } from '@nestjs/common';

/**
 * Injectable clock: never call `new Date()` in business rules.
 * In tests: `.overrideProvider(Clock).useValue(new FixedClock('2026-12-09T15:00:00Z'))`.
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
