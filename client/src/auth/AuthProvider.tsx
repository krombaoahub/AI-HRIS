import type { CurrentUser, LoginDTO } from '@app/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '@/api/auth';
import { ApiRequestError, onApiError, UNEXPECTED_MESSAGE } from '@/api/http';
import { AuthContext, type AuthState } from './context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    authApi.getCurrentUser().then(
      (user) => {
        if (current) setState({ status: 'signedIn', current: user });
      },
      (error: unknown) => {
        if (!current) return;
        if (error instanceof ApiRequestError && error.code === 'UNAUTHENTICATED') {
          setState({ status: 'signedOut', reason: 'initial' });
        } else {
          const message = error instanceof Error ? error.message : UNEXPECTED_MESSAGE;
          setState({ status: 'error', message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [attempt]);

  const setCurrent = useCallback((user: CurrentUser) => {
    // Ignored once signed out, so that a late response cannot sign anybody back in.
    setState((previous) =>
      previous.status === 'signedIn' ? { status: 'signedIn', current: user } : previous,
    );
  }, []);

  const refresh = useCallback(async () => {
    try {
      setCurrent(await authApi.getCurrentUser());
    } catch {
      // An ended session is handled by the listener below; anything else keeps the screen.
    }
  }, [setCurrent]);

  useEffect(
    () =>
      onApiError((error) => {
        if (error.code === 'UNAUTHENTICATED') {
          setState((previous) =>
            previous.status === 'signedIn'
              ? { status: 'signedOut', reason: 'ended' }
              : previous,
          );
        } else if (error.code === 'PASSWORD_CHANGE_REQUIRED') {
          void refresh();
        }
      }),
    [refresh],
  );

  const signIn = useCallback(async (body: LoginDTO) => {
    const user = await authApi.login(body);
    setState({ status: 'signedIn', current: user });
  }, []);

  const signOut = useCallback(async () => {
    await authApi.logout();
    setState({ status: 'signedOut', reason: 'signedOut' });
  }, []);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const value = useMemo(
    () => ({ state, signIn, signOut, retry, refresh, setCurrent }),
    [state, signIn, signOut, retry, refresh, setCurrent],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
