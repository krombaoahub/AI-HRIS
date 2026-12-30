import type { CalendarItem } from '@app/shared';
import { Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { itemLabel, KIND_STYLES } from './itemMeta';

export function ItemButton({
  item,
  onSelect,
}: {
  item: CalendarItem;
  onSelect: (item: CalendarItem) => void;
}) {
  const { icon: Icon, className } = KIND_STYLES[item.kind];
  const pending = item.kind === 'leave' && item.status === 'pending';
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={cn(
        'flex w-full items-start gap-1 rounded border px-1.5 py-1 text-left text-xs font-medium [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
        pending && 'border-2 border-dashed',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
      {pending && <Clock aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />}
      <span>{itemLabel(item)}</span>
    </button>
  );
}
