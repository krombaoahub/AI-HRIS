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
            ? 'rounded-lg border border-green-700 bg-green-100 px-4 py-3 text-sm text-green-900'
            : 'sr-only',
        )}
      >
        {notice.success}
      </div>
      {notice.error && <Alert variant="destructive">{notice.error}</Alert>}
    </>
  );
}
