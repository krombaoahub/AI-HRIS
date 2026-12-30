import { dateInTimeZone } from '@app/shared';
import type { DataStore } from '../repositories/dataStore';
import type { LoginThrottle } from '../utils/loginThrottle';

/** What every service needs. */
export interface ServiceContext {
  store: DataStore;
  companyTimeZone: string;
  now: () => Date;
  scryptCost: number;
  sessionTtlMs: number;
  /** Keyed by employee id; a password reset clears it. */
  passwordChangeThrottle: LoginThrottle;
}

/** The signed-in caller. Rights are always read fresh from the store. */
export interface AuthContext {
  employeeId: string;
  tokenHash: string;
}

export function today(ctx: ServiceContext): string {
  return dateInTimeZone(ctx.now(), ctx.companyTimeZone);
}

export function timestamp(ctx: ServiceContext): string {
  return ctx.now().toISOString();
}
