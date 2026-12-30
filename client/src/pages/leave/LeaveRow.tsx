import type { LeaveRequest } from '@app/shared';
import type { ComponentProps, ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { DAY_PART_LABELS, LEAVE_STATUS_LABELS, LEAVE_TYPE_LABELS } from '@/labels';
import { formatDateRange, formatDays } from '@/lib/format';

const STATUS_VARIANTS: Record<LeaveRequest['status'], ComponentProps<typeof Badge>['variant']> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
  cancelled: 'outline',
};

export function LeaveRow({
  request,
  showEmployee = false,
  children,
}: {
  request: LeaveRequest;
  showEmployee?: boolean;
  children?: ReactNode;
}) {
  return (
    <li>
      <Card className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
          {showEmployee && (
            <p className="font-semibold">
              {request.employeeName}
              {request.departmentName && `, ${request.departmentName}`}
            </p>
          )}
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{LEAVE_TYPE_LABELS[request.type]}</span>
            <Badge variant={STATUS_VARIANTS[request.status]}>
              {LEAVE_STATUS_LABELS[request.status]}
            </Badge>
          </p>
          <p>
            {formatDateRange(request.startDate, request.endDate)}, {formatDays(request.days)}
            {request.dayPart !== 'full' && `, ${DAY_PART_LABELS[request.dayPart]}`}
          </p>
          <p className="whitespace-pre-wrap text-muted-foreground">{request.reason}</p>
          {request.decisionNote && <p>Note: {request.decisionNote}</p>}
          {request.decidedByName && (
            <p className="text-muted-foreground">Decided by {request.decidedByName}</p>
          )}
        </div>
        <div className="flex gap-2">{children}</div>
      </Card>
    </li>
  );
}
