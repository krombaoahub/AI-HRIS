import type { ReactNode } from 'react';
import type { Resource } from '@/hooks/useResource';
import { LoadError } from './LoadError';
import { Loading } from './Loading';

/** Loading and failure around loaded data. Old data stays visible while it reloads. */
export function ResourceView<T>({
  resource,
  children,
}: {
  resource: Resource<T>;
  children: (data: T) => ReactNode;
}) {
  const { data, error, isLoading, reload } = resource;
  return (
    <>
      {error !== null && <LoadError message={error.message} onRetry={() => void reload()} />}
      {data !== undefined ? children(data) : isLoading ? <Loading /> : null}
    </>
  );
}
