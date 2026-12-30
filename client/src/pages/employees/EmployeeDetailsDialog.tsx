import { can, type Employee } from '@app/shared';
import { getLeaveBalances } from '@/api/leave';
import { useCurrentUser } from '@/auth/useAuth';
import { AdjustBalanceForm } from '@/components/AdjustBalanceForm';
import { AppDialog } from '@/components/AppDialog';
import { Avatar } from '@/components/Avatar';
import { BalanceList } from '@/components/BalanceList';
import { DetailList } from '@/components/DetailList';
import { ResourceView } from '@/components/ResourceView';
import { useResource } from '@/hooks/useResource';
import { useState } from 'react';
import { employeeDetails } from './employeeDetails';

function Balances({
  employeeId,
  onPending,
}: {
  employeeId: string;
  onPending: (pending: boolean) => void;
}) {
  const { today } = useCurrentUser();
  const balances = useResource(() => getLeaveBalances(undefined, employeeId), employeeId);
  return (
    <>
      <ResourceView resource={balances}>
        {(summary) => (
          <section className="space-y-2">
            <h3 className="font-semibold">Leave balances {summary.year}</h3>
            <BalanceList summary={summary} />
          </section>
        )}
      </ResourceView>
      <AdjustBalanceForm
        employeeId={employeeId}
        today={today}
        onSaved={balances.reload}
        onPending={onPending}
      />
    </>
  );
}

export function EmployeeDetailsDialog({
  employee,
  onClose,
}: {
  employee: Employee;
  onClose: () => void;
}) {
  const { user } = useCurrentUser();
  const [pending, setPending] = useState(false);
  const showBalances = can(user.role, 'leave.adjustBalances') && employee.id !== user.id;
  return (
    <AppDialog
      title="Employee details"
      description={employee.name}
      pending={pending}
      onClose={onClose}
    >
      <Avatar person={employee} size="lg" />
      <DetailList details={employeeDetails(employee)} />
      {showBalances && <Balances employeeId={employee.id} onPending={setPending} />}
    </AppDialog>
  );
}
