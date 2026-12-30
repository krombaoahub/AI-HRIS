import { useEffect, useState } from 'react';

/** The server's time plus the time elapsed since it was received. */
export function useServerClock(serverTime: string): Date {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Date.now() - started), 1000);
    return () => clearInterval(timer);
  }, [serverTime]);
  return new Date(Date.parse(serverTime) + elapsed);
}
