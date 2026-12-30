import { TooManyAttemptsError } from './appError';

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 10_000;

interface Failures {
  count: number;
  firstAt: number;
}

/** In-memory password throttle. */
export class LoginThrottle {
  private readonly failures = new Map<string, Failures>();

  constructor(private readonly now: () => Date) {}

  /**
   * Call before checking a password. The attempt counts as a failure until
   * `clear` is called, so parallel guesses cannot get past the limit.
   * Throws when the key is full.
   */
  attempt(key: string): void {
    const retryAfter = this.count(key);
    if (retryAfter !== undefined) throw new TooManyAttemptsError(retryAfter);
  }

  /** Like `attempt`, but answers false when the key is full, for limits that must stay silent. */
  tryAttempt(key: string): boolean {
    return this.count(key) === undefined;
  }

  clear(key: string): void {
    this.failures.delete(key);
  }

  /** Counts an attempt, or returns the seconds left when the key is already full. */
  private count(key: string): number | undefined {
    const time = this.now().getTime();
    let entry = this.failures.get(key);
    if (entry && time - entry.firstAt >= WINDOW_MS) {
      this.failures.delete(key);
      entry = undefined;
    }
    if (!entry) {
      this.makeRoom(time);
      this.failures.set(key, { count: 1, firstAt: time });
      return undefined;
    }
    if (entry.count >= MAX_FAILURES) {
      return Math.ceil((entry.firstAt + WINDOW_MS - time) / 1000);
    }
    entry.count += 1;
    return undefined;
  }

  private makeRoom(time: number): void {
    if (this.failures.size < MAX_KEYS) return;
    this.failures.forEach((entry, key) => {
      if (time - entry.firstAt >= WINDOW_MS) this.failures.delete(key);
    });
    // A Map iterates in insertion order, so the first key is the oldest.
    for (const key of Array.from(this.failures.keys())) {
      if (this.failures.size < MAX_KEYS) break;
      this.failures.delete(key);
    }
  }
}
