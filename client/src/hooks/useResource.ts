import { useCallback, useEffect, useRef, useState } from 'react';

export interface Resource<T> {
  data: T | undefined;
  isLoading: boolean;
  error: Error | null;
  /** Resolves when the reload has finished, successfully or not. */
  reload: () => Promise<void>;
}

interface State<T> {
  key: string;
  data: T | undefined;
  isLoading: boolean;
  error: Error | null;
}

export function useResource<T>(load: () => Promise<T>, key: string): Resource<T> {
  const [state, setState] = useState<State<T>>({
    key,
    data: undefined,
    isLoading: true,
    error: null,
  });
  const [version, setVersion] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const waiting = useRef<Array<() => void>>([]);

  useEffect(() => {
    let current = true;
    const finish = (result: Partial<State<T>>) => {
      if (!current) return;
      setState((previous) => ({ ...previous, ...result, key, isLoading: false }));
      waiting.current.splice(0).forEach((resolve) => resolve());
    };
    setState((previous) =>
      previous.key === key
        ? { ...previous, isLoading: true }
        : { key, data: undefined, isLoading: true, error: null },
    );
    loadRef.current().then(
      (data) => finish({ data, error: null }),
      (reason: unknown) =>
        finish({ error: reason instanceof Error ? reason : new Error(String(reason)) }),
    );
    return () => {
      current = false;
    };
  }, [key, version]);

  const reload = useCallback(
    () =>
      new Promise<void>((resolve) => {
        waiting.current.push(resolve);
        setVersion((value) => value + 1);
      }),
    [],
  );

  const outdated = state.key !== key;
  return {
    data: outdated ? undefined : state.data,
    isLoading: outdated || state.isLoading,
    error: outdated ? null : state.error,
    reload,
  };
}
