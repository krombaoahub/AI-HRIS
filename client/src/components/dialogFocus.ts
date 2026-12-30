import { useState } from 'react';

/** Returns focus to whatever opened a dialog, or to the page heading if that is gone. */
export function useReturnFocus(): (event: Event) => void {
  const [opener] = useState(() => document.activeElement);
  return (event: Event) => {
    event.preventDefault();
    if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) {
      opener.focus();
    } else {
      document.querySelector('h1')?.focus();
    }
  };
}
