import { HttpException, HttpStatus } from '@nestjs/common';

const HOUR_MS = 60 * 60 * 1000;

/** In-memory cap on calls per key in a rolling hour. */
export class HourlyLimiter {
  private readonly recentCalls = new Map<string, number[]>();

  constructor(
    private readonly limit: number,
    private readonly message: string,
  ) {}

  consume(key: string): void {
    const now = Date.now();
    const recent = (this.recentCalls.get(key) ?? []).filter((at) => now - at < HOUR_MS);
    this.recentCalls.set(key, recent);
    if (recent.length >= this.limit) {
      throw new HttpException(this.message, HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
  }
}
