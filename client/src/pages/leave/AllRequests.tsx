import { LeaveStatusSchema, type LeaveRequest, type LeaveStatus } from '@app/shared';
import { useState } from 'react';
import { cancelLeaveRequest, listLeaveRequests } from '@/api/leave';
import { useCurrentUser } from '@/auth/useAuth';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { formatDate, formatDateRange } from '@/lib/format';
import { AllRequestsFilters } from './AllRequestsFilters';
import { LeaveRow } from './LeaveRow';

/** Everyone else's requests, so that they can be cancelled. */
export function AllRequests() {
  const { user, today } = useCurrentUser();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [status, setStatus] = useState<LeaveStatus | ''>('');
  const resource = useResource(
    async () => {
      const requests = await listLeaveRequests({
        scope: 'company',
        year,
        status: status || undefined,
      });
      return requests.filter((request) => request.employeeId !== user.id);
    },
    `${year}:${status}`,
  );
  const dialogs = useDialogs<LeaveRequest>(resource.reload);
  const { dialog } = dialogs;

  return (
    <>
      <Notices notice={dialogs.notice} />
      <AllRequestsFilters
        today={today}
        year={year}
        status={status}
        onYearChange={setYear}
        onStatusChange={(value) => {
          const parsed = LeaveStatusSchema.safeParse(value);
          setStatus(parsed.success ? parsed.data : '');
        }}
      />
      <ResourceView resource={resource}>
        {(requests) =>
          requests.length === 0 ? (
            <EmptyState message="No leave requests match." />
          ) : (
            <ul className="space-y-3">
              {requests.map((request) => (
                <LeaveRow key={request.id} request={request} showEmployee>
                  {request.canCancel && (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Cancel request of ${request.employeeName}, ${LEAVE_TYPE_LABELS[request.type]}, ${formatDate(request.startDate)}`}
                      onClick={() => dialogs.open(request)}
                    >
                      Cancel request
                    </Button>
                  )}
                </LeaveRow>
              ))}
            </ul>
          )
        }
      </ResourceView>
      {dialog && (
        <ConfirmDialog
          title="Cancel this request?"
          description={`${dialog.employeeName}, ${LEAVE_TYPE_LABELS[dialog.type]}, ${formatDateRange(dialog.startDate, dialog.endDate)}. Any days charged return to their balance.`}
          confirmLabel="Cancel request"
          cancelLabel="Keep request"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onError={(failure) => {
            // It changed in the meantime; refresh the list behind the dialog.
            if (failure.code === 'LEAVE_NOT_CANCELLABLE') void resource.reload();
          }}
          onConfirm={async () => {
            await cancelLeaveRequest(dialog.id);
            await dialogs.done('Leave request cancelled.');
          }}
        />
      )}
    </>
  );
}
