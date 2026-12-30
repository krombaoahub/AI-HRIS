import type { CalendarItem } from '@app/shared';
import { CalendarCheck, Flag, Megaphone, UserMinus, type LucideIcon } from 'lucide-react';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { halfDaySuffix } from '@/lib/format';

export const KIND_STYLES: Record<CalendarItem['kind'], { icon: LucideIcon; className: string }> = {
  holiday: { icon: Flag, className: 'border-red-700 bg-red-100 text-red-900' },
  announcement: { icon: Megaphone, className: 'border-blue-700 bg-blue-100 text-blue-900' },
  leave: { icon: CalendarCheck, className: 'border-green-700 bg-green-100 text-green-900' },
  absence: { icon: UserMinus, className: 'border-gray-600 bg-gray-100 text-gray-900' },
};

export function itemLabel(item: CalendarItem): string {
  switch (item.kind) {
    case 'holiday':
      return `Holiday: ${item.name}`;
    case 'announcement':
      return `Announcement: ${item.title}`;
    case 'leave': {
      const pending = item.status === 'pending' ? ' (pending)' : '';
      const type = LEAVE_TYPE_LABELS[item.type];
      return `${item.employeeName}: ${type}${halfDaySuffix(item.dayPart)}${pending}`;
    }
    case 'absence':
      return `${item.employeeName}: On leave${halfDaySuffix(item.dayPart)}`;
  }
}

export function itemKey(item: CalendarItem): string {
  switch (item.kind) {
    case 'holiday':
      return item.holidayId;
    case 'announcement':
      return item.announcementId;
    case 'leave':
      return item.requestId;
    case 'absence':
      return `${item.employeeId}-${item.startDate}-${item.dayPart}`;
  }
}
