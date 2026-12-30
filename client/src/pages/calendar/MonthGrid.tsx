import type { CalendarItem } from '@app/shared';
import { formatDate, formatMonth } from '@/lib/format';
import { gridWeeks, holidayDatesOf, itemsOn } from '@/lib/month';
import { cn } from '@/lib/utils';
import { ItemButton } from './ItemButton';
import { itemKey } from './itemMeta';

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MAX_PER_CELL = 3;

export function MonthGrid({
  month,
  today,
  items,
  onSelect,
  onMore,
}: {
  month: string;
  today: string;
  items: CalendarItem[];
  onSelect: (item: CalendarItem) => void;
  onMore: (date: string) => void;
}) {
  const holidays = holidayDatesOf(items);
  return (
    <div
      role="region"
      aria-label="Month view"
      tabIndex={0}
      className="relative overflow-x-auto rounded-lg border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
    >
      <table className="w-full min-w-[44rem] table-fixed border-collapse">
        <caption className="sr-only">Calendar for {formatMonth(month)}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" className="bg-muted/60 p-2 text-xs font-medium">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {gridWeeks(month).map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const onDay = itemsOn(items, date, holidays);
                const isToday = date === today;
                return (
                  <td
                    key={date}
                    aria-current={isToday ? 'date' : undefined}
                    className={cn(
                      'h-28 border p-1 align-top',
                      !date.startsWith(month) && 'bg-muted/50 text-muted-foreground',
                      isToday && 'border-2 border-primary',
                    )}
                  >
                    <p className="mb-1 flex items-center gap-1 text-xs">
                      <span aria-hidden="true">{Number(date.slice(8))}</span>
                      <span className="sr-only">{formatDate(date)}</span>
                      {isToday && <span className="font-bold">Today</span>}
                    </p>
                    <div className="space-y-1">
                      {onDay.slice(0, MAX_PER_CELL).map((item) => (
                        <ItemButton key={itemKey(item)} item={item} onSelect={onSelect} />
                      ))}
                      {onDay.length > MAX_PER_CELL && (
                        <button
                          type="button"
                          onClick={() => onMore(date)}
                          className="rounded px-1 text-xs font-medium underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          +{onDay.length - MAX_PER_CELL} more
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
