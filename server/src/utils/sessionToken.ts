import { createHash, randomBytes } from 'crypto';

export function createSessionToken(): string {
  return randomBytes(32).toString('hex');
}

/** Only this is stored, so a leaked data file holds no usable session. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
