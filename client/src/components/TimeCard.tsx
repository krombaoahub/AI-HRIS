import { dateInTimeZone, type AttendanceToday } from '@app/shared';
import { LogIn, LogOut } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useTimeClock } from '@/hooks/useTimeClock';
import { ATTENDANCE_STATE_LABELS } from '@/labels';
import { formatDate, formatMinutes, formatTime } from '@/lib/format';

function sinceText({ state, openEntry, entries, date }: AttendanceToday, timeZone: string) {
  if (openEntry !== null) {
    const day = openEntry.workDate === date ? '' : ` on ${formatDate(openEntry.workDate)}`;
    return `Since ${formatTime(openEntry.timeIn, timeZone)}${day}`;
  }
  const last = [...entries].reverse().find((entry) => entry.timeOut !== null);
  if (state !== 'finished' || !last?.timeOut) return null;
  return `Timed out at ${formatTime(last.timeOut, timeZone)}`;
}

export function TimeCard({
  attendance,
  timeZone,
  onChanged,
}: {
  attendance: AttendanceToday;
  timeZone: string;
  onChanged: () => Promise<void>;
}) {
  const clock = useTimeClock(attendance, onChanged);
  const working = attendance.state === 'working';
  const since = sinceText(attendance, timeZone);

  return (
    <section aria-label="Time in and out">
      <Card>
        <CardContent className="flex flex-col gap-4 pt-4 sm:pt-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xl font-semibold">{ATTENDANCE_STATE_LABELS[attendance.state]}</p>
              <p className="text-sm">
                Worked today: <strong>{formatMinutes(attendance.workedMinutes)}</strong>
              </p>
              {since && <p className="text-sm text-muted-foreground">{since}</p>}
              <p className="text-sm text-muted-foreground">
                {formatDate(dateInTimeZone(clock.now, timeZone))},{' '}
                {formatTime(clock.now.toISOString(), timeZone)} company time
              </p>
            </div>
            <div className="flex max-w-xs flex-col items-start gap-2">
              <Button size="lg" disabled={clock.pending} onClick={clock.toggle}>
                {working ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
                {working ? 'Time out' : 'Time in'}
              </Button>
              {attendance.locationRequired && (
                <p className="text-sm text-muted-foreground">
                  Your location is checked when you time in or out. It is not saved.
                </p>
              )}
            </div>
          </div>
          {attendance.staleCount > 0 && (
            <p className="rounded-md border border-warning bg-warning-subtle px-3 py-2 text-sm text-warning-strong">
              You have an entry without a time out. Ask HR to correct it.
            </p>
          )}
          <p role="status" className="text-sm font-medium empty:hidden">
            {clock.message}
          </p>
          {clock.error && <Alert variant="destructive">{clock.error}</Alert>}
        </CardContent>
      </Card>
    </section>
  );
}
