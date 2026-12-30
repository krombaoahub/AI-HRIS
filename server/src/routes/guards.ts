import type { RequestHandler } from 'express';
import { requirePasswordChanged } from '../middleware/requireAuth';

/**
 * Middleware chains, in the order of checks. They are attached per route, never
 * with `router.use`, so unknown paths give 404 and not 401.
 */
export interface Guards {
  /** Signed in; for /auth routes, which work with a temporary password. */
  session: RequestHandler[];
  /** Signed in and past the temporary password. */
  user: RequestHandler[];
}

export function createGuards(requireAuth: RequestHandler): Guards {
  return { session: [requireAuth], user: [requireAuth, requirePasswordChanged] };
}
