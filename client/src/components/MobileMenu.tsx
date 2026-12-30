import { Menu } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

/** The sidebar as a dialog on narrow screens. It closes after navigation. */
export function MobileMenu({ children }: { children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const navigated = useRef(false);

  function openMenu() {
    navigated.current = false;
    setOpen(true);
  }

  function closeAfterNavigation() {
    navigated.current = true;
    setOpen(false);
  }

  return (
    <>
      <Button ref={button} variant="outline" size="sm" onClick={openMenu}>
        <Menu aria-hidden="true" />
        Open menu
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (navigated.current) document.querySelector('h1')?.focus();
            else button.current?.focus();
          }}
        >
          <DialogTitle className="text-lg font-semibold">Menu</DialogTitle>
          <DialogDescription className="sr-only">Choose a page or sign out.</DialogDescription>
          {children(closeAfterNavigation)}
        </DialogContent>
      </Dialog>
    </>
  );
}
