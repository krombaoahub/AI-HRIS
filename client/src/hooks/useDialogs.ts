import { useState } from 'react';
import { useNotice } from './useNotice';

/** Which dialog of a page is open, and what happens after its change. */
export function useDialogs<D>(reload: () => Promise<void>) {
  const [dialog, setDialog] = useState<D | null>(null);
  const notice = useNotice();
  return {
    dialog,
    notice,
    open: setDialog,
    close: () => setDialog(null),
    /** Reloads first, so that focus can tell whether the opening button is gone. */
    done: async (message: string) => {
      await reload();
      setDialog(null);
      notice.showSuccess(message);
    },
    notFound: (message: string) => {
      setDialog(null);
      notice.showError(message);
      void reload();
    },
  };
}

/** What a dialog that changes something needs from its page. */
export interface DialogActions {
  close: () => void;
  done: (message: string) => Promise<void>;
  notFound: (message: string) => void;
}
