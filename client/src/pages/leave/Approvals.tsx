import { recordScopesFor, type LeaveRequest } from '@app/shared';
import { listLeaveRequests } from '@/api/leave';
import { useCurrentUser } from '@/auth/useAuth';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { formatDate } from '@/lib/format';
import { DecisionDialog, type Decision } from './DecisionDialog';
import { LeaveRow } from './LeaveRow';

interface Open {
  decision: Decision;
  request: LeaveRequest;
}

/** The name alone, unless the same person has several requests in the list. */
function recordName(request: LeaveRequest, all: LeaveRequest[]): string {
  const repeated = all.filter((other) => other.employeeId === request.employeeId).length > 1;
  return repeated
    ? `${request.employeeName}, ${LEAVE_TYPE_LABELS[request.type]}, ${formatDate(request.startDate)}`
    : request.employeeName;
}

export function Approvals() {
  const { user } = useCurrentUser();
  const scopes = recordScopesFor(user.role);
  const scope = scopes[scopes.length - 1];
  const resource = useResource(
    async () => {
      const requests = await listLeaveRequests({ scope, status: 'pending' });
      return requests.filter((request) => request.canDecide);
    },
    scope,
  );
  const dialogs = useDialogs<Open>(resource.reload);

  return (
    <>
      <Notices notice={dialogs.notice} />
      <ResourceView resource={resource}>
        {(requests) =>
          requests.length === 0 ? (
            <EmptyState message="No requests waiting for you." />
          ) : (
            <ul className="space-y-3">
              {requests.map((request) => (
                <LeaveRow key={request.id} request={request} showEmployee>
                  <Button
                    size="sm"
                    aria-label={`Approve ${recordName(request, requests)}`}
                    onClick={() => dialogs.open({ decision: 'approve', request })}
                  >
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Reject ${recordName(request, requests)}`}
                    onClick={() => dialogs.open({ decision: 'reject', request })}
                  >
                    Reject
                  </Button>
                </LeaveRow>
              ))}
            </ul>
          )
        }
      </ResourceView>
      {dialogs.dialog && (
        <DecisionDialog
          {...dialogs.dialog}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
          reload={resource.reload}
        />
      )}
    </>
  );
}
