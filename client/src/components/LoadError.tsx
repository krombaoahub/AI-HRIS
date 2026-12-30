import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="space-y-3">
      <Alert variant="destructive">{message}</Alert>
      <Button variant="outline" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
