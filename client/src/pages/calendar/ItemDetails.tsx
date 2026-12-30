import type { CalendarItem } from '@app/shared';
import { AppDialog } from '@/components/AppDialog';
import { DetailList, type Detail } from '@/components/DetailList';
import { DAY_PART_LABELS, LEAVE_STATUS_LABELS, LEAVE_TYPE_LABELS } from '@/labels';
import { formatDateRange, formatDays } from '@/lib/format';
import { itemLabel } from './itemMeta';

/** Only what the server sent: a redacted absence has nothing more to show. */
function detailsOf(item: CalendarItem): Detail[] {
  const dates: Detail = ['Dates', formatDateRange(item.startDate, item.endDate)];
  switch (item.kind) {
    case 'holiday':
      return [['Holiday', item.name], dates];
    case 'announcement':
      return [['Title', item.title], dates, ['Message', item.body]];
    case 'absence':
      return [['Employee', item.employeeName], dates, ['Day part', DAY_PART_LABELS[item.dayPart]]];
    case 'leave':
      return [
        ['Employee', item.employeeName],
        ['Department', item.departmentName ?? 'None'],
        ['Type', LEAVE_TYPE_LABELS[item.type]],
        ['Status', LEAVE_STATUS_LABELS[item.status]],
        dates,
        ['Day part', DAY_PART_LABELS[item.dayPart]],
        ['Days', formatDays(item.days)],
        ['Reason', item.reason],
      ];
  }
}

export function ItemDetails({ item, onClose }: { item: CalendarItem; onClose: () => void }) {
  return (
    <AppDialog title={itemLabel(item)} description="Calendar event details" onClose={onClose}>
      <DetailList details={detailsOf(item)} />
    </AppDialog>
  );
}
