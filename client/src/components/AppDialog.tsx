import type { ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useReturnFocus } from './dialogFocus';

/** Mounted only while open, so that its contents start fresh every time. */
export function AppDialog({
  title,
  description,
  pending = false,
  onClose,
  children,
}: {
  title: string;
  description: string;
  pending?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const returnFocus = useReturnFocus();
  const block = (event: Event) => {
    if (pending) event.preventDefault();
  };
  const handleEscape = (event: KeyboardEvent) => {
    // The first Escape closes an open list inside the dialog, not the dialog.
    const inOpenList =
      event.target instanceof Element &&
      event.target.matches('[role="combobox"][aria-expanded="true"]');
    if (pending || inOpenList) event.preventDefault();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent
        closeDisabled={pending}
        onCloseAutoFocus={returnFocus}
        onEscapeKeyDown={handleEscape}
        onInteractOutside={block}
      >
        <div className="space-y-1.5 pr-8">
          <DialogTitle className="text-lg font-semibold leading-tight">{title}</DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            {description}
          </DialogDescription>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
