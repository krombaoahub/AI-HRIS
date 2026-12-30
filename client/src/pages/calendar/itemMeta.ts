import type { CalendarItem } from '@app/shared';
import { CalendarCheck, Flag, Megaphone, UserMinus, type LucideIcon } from 'lucide-react';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { halfDaySuffix } from '@/lib/format';

export const KIND_STYLES: Record<CalendarItem['kind'], { icon: LucideIcon; className: string }> = {
  holiday: { icon: Flag, className: 'border-destructive bg-destructive-subtle text-destructive-strong' },
  announcement: { icon: Megaphone, className: 'border-primary bg-primary/10 text-foreground' },
  leave: { icon: CalendarCheck, className: 'border-success bg-success-subtle text-success-strong' },
  absence: { icon: UserMinus, className: 'border-input bg-muted text-foreground' },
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
