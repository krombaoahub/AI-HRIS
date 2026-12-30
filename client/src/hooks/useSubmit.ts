import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiRequestError, UNEXPECTED_MESSAGE } from '@/api/http';

export interface SubmitHandlers {
  /** Takes over when the record no longer exists. */
  onNotFound?: (message: string) => void;
  /** Sees every other failure after it has been stored in `error`. */
  onError?: (error: ApiRequestError) => void;
}

export interface Submit {
  pending: boolean;
  error: string | null;
  /** Runs one change at a time; a second call while one is pending does nothing. */
  run: (action: () => Promise<void>, handlers?: SubmitHandlers) => Promise<void>;
}

export function useSubmit(): Submit {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback<Submit['run']>(async (action, handlers = {}) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      const failure =
        reason instanceof ApiRequestError
          ? reason
          : new ApiRequestError(UNEXPECTED_MESSAGE, null, null, []);
      if (failure.code?.endsWith('_NOT_FOUND') && handlers.onNotFound) {
        handlers.onNotFound(failure.message);
      } else {
        if (mounted.current) setError(failure.message);
        handlers.onError?.(failure);
      }
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }, []);

  return { pending, error, run };
}
