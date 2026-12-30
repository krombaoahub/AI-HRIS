import { Skeleton } from '@/components/ui/skeleton';

export function Loading() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Loading...</span>
      <Skeleton aria-hidden="true" className="h-8 w-1/3" />
      <Skeleton aria-hidden="true" className="h-24 w-full" />
    </div>
  );
}
