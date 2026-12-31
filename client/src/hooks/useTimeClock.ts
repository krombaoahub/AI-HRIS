import type { AttendanceToday, TimeClockDTO } from '@app/shared';
import { useEffect, useRef, useState } from 'react';
import { timeIn, timeOut } from '@/api/attendance';
import { currentPosition, GeolocationError } from '@/lib/geolocation';
import { useServerClock } from './useServerClock';
import { useSubmit } from './useSubmit';

export function useTimeClock(attendance: AttendanceToday, onChanged: () => Promise<void>) {
  const { pending, error, run } = useSubmit();
  const [message, setMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const now = useServerClock(attendance.serverTime);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Asked anew on every press and never kept. */
  async function locate() {
    setLocating(true);
    try {
      return await currentPosition();
    } finally {
      setLocating(false);
    }
  }

  function toggle() {
    const working = attendance.state === 'working';
    setMessage('');
    setLocationError(null);
    void run(
      async () => {
        const body: TimeClockDTO = {};
        if (attendance.locationRequired) {
          try {
            body.position = await locate();
          } catch (reason) {
            if (!(reason instanceof GeolocationError)) throw reason;
            if (!mounted.current) return;
            setLocationError(reason.message);
            // The last work location may have been deleted meanwhile.
            await onChanged();
            return;
          }
          // Somebody who has left the card no longer means to time in or out.
          if (!mounted.current) return;
        }
        await (working ? timeOut(body) : timeIn(body));
        await onChanged();
        setMessage(working ? 'Timed out.' : 'Timed in.');
      },
      // A conflict means the card is out of date.
      {
        onError: (failure) => {
          if (failure.status === 409) void onChanged();
        },
      },
    );
  }

  return {
    pending,
    error: locationError ?? error,
    message: locating ? 'Checking your location. Allow access if your browser asks.' : message,
    now,
    toggle,
  };
}
