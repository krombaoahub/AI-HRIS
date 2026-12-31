import { dateInTimeZone, isValidTimeZone } from '@app/shared';
import type { Database, DataStore } from '../repositories/dataStore';
import type { LoginThrottle } from '../utils/loginThrottle';

/** What every service needs. */
export interface ServiceContext {
  store: DataStore;
  /** The server default, used while the admin has chosen no zone. */
  defaultTimeZone: string;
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

/**
 * The zone in use: the admin's choice, or the server default if there is none or this
 * server does not know it. It changes while the server runs, so never keep the result:
 * ask per request, and inside `mutate` from the draft.
 */
export function companyTimeZone(db: Readonly<Database>, defaultTimeZone: string): string {
  const chosen = db.settings.companyTimeZone;
  return chosen !== null && isValidTimeZone(chosen) ? chosen : defaultTimeZone;
}

export function today(ctx: ServiceContext, db: Readonly<Database>): string {
  return dateInTimeZone(ctx.now(), companyTimeZone(db, ctx.defaultTimeZone));
}

export function timestamp(ctx: ServiceContext): string {
  return ctx.now().toISOString();
}
