import { dateInTimeZone, type AttendanceEntry } from '@app/shared';
import type { ReactNode } from 'react';
import { TableScroll } from '@/components/TableScroll';
import { formatDate, formatMinutes, formatTime } from '@/lib/format';

function timeOutText(entry: AttendanceEntry, timeZone: string): string {
  if (entry.timeOut === null) return '-';
  const dayIn = dateInTimeZone(new Date(entry.timeIn), timeZone);
  const later = dateInTimeZone(new Date(entry.timeOut), timeZone) > dayIn;
  return `${formatTime(entry.timeOut, timeZone)}${later ? ' (+1 day)' : ''}`;
}

export function HistoryTable({
  entries,
  timeZone,
  showEmployee,
  action,
}: {
  entries: AttendanceEntry[];
  timeZone: string;
  showEmployee: boolean;
  action?: (entry: AttendanceEntry) => ReactNode;
}) {
  return (
    <TableScroll label="Attendance history">
      <thead>
        <tr>
          <th scope="col">Date</th>
          {showEmployee && <th scope="col">Employee</th>}
          <th scope="col">Time in</th>
          <th scope="col">Time out</th>
          <th scope="col">Worked</th>
          <th scope="col">Notes</th>
          {action && (
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.id}>
            <td className="whitespace-nowrap">{formatDate(entry.workDate)}</td>
            {showEmployee && <td>{entry.employeeName}</td>}
            <td>{formatTime(entry.timeIn, timeZone)}</td>
            <td className="whitespace-nowrap">{timeOutText(entry, timeZone)}</td>
            <td className="whitespace-nowrap">
              {entry.workedMinutes === null ? '-' : formatMinutes(entry.workedMinutes)}
            </td>
            <td className="[overflow-wrap:anywhere]">
              {entry.isStale && <p className="font-medium text-warning-strong">Missing time out</p>}
              {entry.correction && (
                <p>
                  Corrected by {entry.correction.byName}: {entry.correction.reason}
                </p>
              )}
            </td>
            {action && <td>{action(entry)}</td>}
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}
