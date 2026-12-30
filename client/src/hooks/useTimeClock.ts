import type { AttendanceToday } from '@app/shared';
import { useState } from 'react';
import { timeIn, timeOut } from '@/api/attendance';
import { useServerClock } from './useServerClock';
import { useSubmit } from './useSubmit';

export function useTimeClock(attendance: AttendanceToday, onChanged: () => Promise<void>) {
  const { pending, error, run } = useSubmit();
  const [message, setMessage] = useState('');
  const now = useServerClock(attendance.serverTime);

  function toggle() {
    const working = attendance.state === 'working';
    setMessage('');
    void run(
      async () => {
        await (working ? timeOut() : timeIn());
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

  return { pending, error, message, now, toggle };
}
