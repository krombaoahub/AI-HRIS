import { useAuth } from '@/auth/useAuth';
import { LoadError } from './LoadError';
import { Loading } from './Loading';

/** Shown until GET /auth/me has answered. */
export function SessionScreen() {
  const { state, retry } = useAuth();
  return (
    <main className="mx-auto max-w-md p-6">
      {state.status === 'error' ? (
        <LoadError message={state.message} onRetry={retry} />
      ) : (
        <Loading />
      )}
    </main>
  );
}
