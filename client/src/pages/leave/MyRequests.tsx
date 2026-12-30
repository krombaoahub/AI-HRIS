import type { LeaveRequest } from '@app/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { cancelLeaveRequest, getLeaveBalances, listLeaveRequests } from '@/api/leave';
import { useCurrentUser } from '@/auth/useAuth';
import { BalanceList } from '@/components/BalanceList';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { YearSelect } from '@/components/YearSelect';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { formatDate } from '@/lib/format';
import { LeaveRow } from './LeaveRow';
import { RequestLeaveDialog } from './RequestLeaveDialog';

type Open = { kind: 'request' } | { kind: 'cancel'; request: LeaveRequest };

export function MyRequests() {
  const { today } = useCurrentUser();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const resource = useResource(
    () => Promise.all([getLeaveBalances(year), listLeaveRequests({ scope: 'mine', year })]),
    String(year),
  );
  const dialogs = useDialogs<Open>(resource.reload);
  const { dialog } = dialogs;

  return (
    <>
      <Notices notice={dialogs.notice} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <YearSelect today={today} value={year} onChange={setYear} />
        <Button onClick={() => dialogs.open({ kind: 'request' })}>
          <Plus aria-hidden="true" />
          Request leave
        </Button>
      </div>
      <ResourceView resource={resource}>
        {([summary, requests]) => (
          <>
            <BalanceList summary={summary} />
            {requests.length === 0 ? (
              <EmptyState message="You have no leave requests for this year." />
            ) : (
              <ul className="space-y-3">
                {requests.map((request) => (
                  <LeaveRow key={request.id} request={request}>
                    {request.canCancel && (
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Cancel request ${LEAVE_TYPE_LABELS[request.type]}, ${formatDate(request.startDate)}`}
                        onClick={() => dialogs.open({ kind: 'cancel', request })}
                      >
                        Cancel request
                      </Button>
                    )}
                  </LeaveRow>
                ))}
              </ul>
            )}
          </>
        )}
      </ResourceView>
      {dialog?.kind === 'request' && (
        <RequestLeaveDialog
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <ConfirmDialog
          title="Cancel this request?"
          description="The days return to your balance."
          confirmLabel="Cancel request"
          cancelLabel="Keep request"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await cancelLeaveRequest(dialog.request.id);
            await dialogs.done('Leave request cancelled.');
          }}
        />
      )}
    </>
  );
}
