import type { CalendarItem } from '@app/shared';
import { EmptyState } from '@/components/EmptyState';
import { formatDateRange } from '@/lib/format';
import { monthRange } from '@/lib/month';
import { ItemButton } from './ItemButton';
import { itemKey } from './itemMeta';

export function EventList({
  month,
  items,
  onSelect,
}: {
  month: string;
  items: CalendarItem[];
  onSelect: (item: CalendarItem) => void;
}) {
  const { first, last } = monthRange(month);
  const inMonth = items.filter((item) => item.startDate <= last && item.endDate >= first);
  if (inMonth.length === 0) return <EmptyState message="Nothing scheduled this month." />;
  return (
    <ul aria-label="Events" className="space-y-2">
      {inMonth.map((item) => (
        <li
          key={itemKey(item)}
          className="grid gap-1 rounded-lg border bg-card p-3 sm:grid-cols-[14rem_1fr] sm:items-center"
        >
          <span className="text-sm text-muted-foreground">
            {formatDateRange(item.startDate, item.endDate)}
          </span>
          <ItemButton item={item} onSelect={onSelect} />
        </li>
      ))}
    </ul>
  );
}
