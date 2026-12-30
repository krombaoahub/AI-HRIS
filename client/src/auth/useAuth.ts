import type { CurrentUser } from '@app/shared';
import { useContext } from 'react';
import { AuthContext, type AuthContextValue } from './context';

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth needs an AuthProvider');
  return value;
}

/** For screens that only render when somebody is signed in. */
export function useCurrentUser(): CurrentUser {
  const { state } = useAuth();
  if (state.status !== 'signedIn') throw new Error('Nobody is signed in');
  return state.current;
}
