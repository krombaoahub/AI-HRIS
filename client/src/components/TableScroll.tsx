import type { ReactNode } from 'react';

/** Wide tables scroll inside their own focusable container, not the page. */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="relative overflow-x-auto rounded-lg border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <table className="w-full text-left text-sm [&_td]:border-t [&_td]:px-3 [&_td]:py-2.5 [&_td]:align-top [&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium [&_tbody_tr:hover]:bg-muted/50 [&_thead]:bg-muted">
        {children}
      </table>
    </div>
  );
}
