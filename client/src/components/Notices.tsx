import { Alert } from '@/components/ui/alert';
import type { Notice } from '@/hooks/useNotice';
import { cn } from '@/lib/utils';

export function Notices({ notice }: { notice: Notice }) {
  return (
    <>
      <div
        role="status"
        className={cn(
          notice.success
            ? 'rounded-lg border border-success bg-success-subtle px-4 py-3 text-sm text-success-strong'
            : 'sr-only',
        )}
      >
        {notice.success}
      </div>
      {notice.error && <Alert variant="destructive">{notice.error}</Alert>}
    </>
  );
}
