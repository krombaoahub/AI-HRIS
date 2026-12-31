import { useEffect, useState } from 'react';

/** Renders the component again at an interval, for what it derives from the current time. */
export function useRerenderEvery(milliseconds: number): void {
  const [, setCount] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setCount((count) => count + 1), milliseconds);
    return () => clearInterval(timer);
  }, [milliseconds]);
}
