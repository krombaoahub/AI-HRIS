import type { FormEvent, ReactNode } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

/** Fields, the server's message and a submit button that is disabled while pending. */
export function Form({
  onSubmit,
  submitLabel,
  pending,
  error,
  children,
}: {
  onSubmit: () => void;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  children: ReactNode;
}) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
  }
  return (
    <form noValidate onSubmit={handleSubmit} className="grid gap-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      {children}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {submitLabel}
      </Button>
    </form>
  );
}
