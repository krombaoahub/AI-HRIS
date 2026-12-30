import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/** The only h1 of a page. It names the document and takes focus after navigation. */
export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const { key } = useLocation();
  const initialKey = useRef(key);

  useEffect(() => {
    document.title = `${title} - HRIS`;
    // "default" is the first entry of the history: nothing has been navigated yet.
    if (initialKey.current !== 'default') ref.current?.focus();
  }, [title]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1
        ref={ref}
        tabIndex={-1}
        className="rounded-sm text-2xl font-bold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {title}
      </h1>
      {children}
    </div>
  );
}
