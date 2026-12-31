import { can, canManageRole, type Employee, type FullEmployee } from '@app/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { listDepartments } from '@/api/departments';
import { deactivateEmployee, listEmployees, reactivateEmployee } from '@/api/employees';
import { useCurrentUser } from '@/auth/useAuth';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { LoadError } from '@/components/LoadError';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDebounced } from '@/hooks/useDebounced';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { EmployeeDetailsDialog } from './employees/EmployeeDetailsDialog';
import { EmployeeDialog } from './employees/EmployeeDialog';
import { EmployeeFilterBar } from './employees/EmployeeFilterBar';
import { EmployeeTable, type RowAction } from './employees/EmployeeTable';
import { ResetPasswordDialog } from './employees/ResetPasswordDialog';

type Open =
  | { kind: 'details'; employee: Employee }
  | { kind: 'add' }
  | { kind: RowAction; employee: FullEmployee };

export function EmployeesPage() {
  const { user } = useCurrentUser();
  const manage = can(user.role, 'employees.manage');
  // An employee sees little beyond their own department, so there is nothing to filter by.
  const byDepartment = can(user.role, 'team.view');
  const [filters, setFilters] = useState({ search: '', departmentId: '', status: 'active' });
  const search = useDebounced(filters.search.trim(), 300);
  const query = {
    search,
    departmentId: filters.departmentId,
    // Only managers of accounts may ask for anything but the default.
    status: manage ? filters.status : undefined,
  };
  const employees = useResource(() => listEmployees(query), JSON.stringify(query));
  const departments = useResource(
    () => (byDepartment ? listDepartments() : Promise.resolve([])),
    'departments',
  );
  const dialogs = useDialogs<Open>(employees.reload);
  const { dialog } = dialogs;
  const actions = { close: dialogs.close, done: dialogs.done, notFound: dialogs.notFound };

  function actionsFor(employee: FullEmployee): RowAction[] {
    if (!canManageRole(user.role, employee.role)) return [];
    const self = employee.id === user.id;
    const list: RowAction[] = ['edit'];
    if (!self) list.push('reset');
    if (employee.status === 'inactive') list.push('reactivate');
    else if (!self) list.push('deactivate');
    return list;
  }

  return (
    <>
      <PageHeading title="Employees">
        {manage && (
          <Button onClick={() => dialogs.open({ kind: 'add' })}>
            <Plus aria-hidden="true" />
            Add employee
          </Button>
        )}
      </PageHeading>
      <Notices notice={dialogs.notice} />
      <EmployeeFilterBar
        values={filters}
        departments={departments.data ?? []}
        showDepartment={byDepartment}
        showStatus={manage}
        onChange={setFilters}
      />
      {departments.error && (
        <LoadError
          message={departments.error.message}
          onRetry={() => void departments.reload()}
        />
      )}
      <ResourceView resource={employees}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState message="No employees match." />
          ) : (
            <EmployeeTable
              employees={list}
              manage={manage}
              actionsFor={actionsFor}
              onSelect={(employee) => dialogs.open({ kind: 'details', employee })}
              onAction={(kind, employee) => dialogs.open({ kind, employee })}
            />
          )
        }
      </ResourceView>
      {dialog?.kind === 'details' && (
        <EmployeeDetailsDialog employee={dialog.employee} onClose={dialogs.close} />
      )}
      {(dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <EmployeeDialog
          employee={dialog.kind === 'edit' ? dialog.employee : null}
          departments={departments.data ?? []}
          reloadDepartments={departments.reload}
          {...actions}
        />
      )}
      {dialog?.kind === 'reset' && <ResetPasswordDialog employee={dialog.employee} {...actions} />}
      {dialog?.kind === 'deactivate' && (
        <ConfirmDialog
          title="Deactivate employee?"
          description={`${dialog.employee.name} is signed out and pending leave is cancelled.`}
          confirmLabel="Deactivate"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await deactivateEmployee(dialog.employee.id);
            await dialogs.done('Employee deactivated.');
          }}
        />
      )}
      {dialog?.kind === 'reactivate' && (
        <ConfirmDialog
          title="Reactivate employee?"
          description={`${dialog.employee.name} will be able to sign in again.`}
          confirmLabel="Reactivate"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await reactivateEmployee(dialog.employee.id);
            await dialogs.done('Employee reactivated.');
          }}
        />
      )}
    </>
  );
}
