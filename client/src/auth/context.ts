import type { CurrentUser, LoginDTO } from '@app/shared';
import { createContext } from 'react';

export type AuthState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'signedOut'; reason: 'initial' | 'ended' | 'signedOut' }
  | { status: 'signedIn'; current: CurrentUser };

export interface AuthContextValue {
  state: AuthState;
  signIn: (body: LoginDTO) => Promise<void>;
  signOut: () => Promise<void>;
  /** Loads GET /auth/me again from the start, after a failure. */
  retry: () => void;
  /** Reloads the signed-in user without clearing the screen. */
  refresh: () => Promise<void>;
  setCurrent: (current: CurrentUser) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
