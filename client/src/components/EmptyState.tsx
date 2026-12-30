export function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
      {message}
    </div>
  );
}
