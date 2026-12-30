import type { Employee, FullEmployee } from '@app/shared';
import { Avatar } from '@/components/Avatar';
import { TableScroll } from '@/components/TableScroll';
import { Button } from '@/components/ui/button';
import { EMPLOYEE_STATUS_LABELS } from '@/labels';

export type RowAction = 'edit' | 'reset' | 'deactivate' | 'reactivate';

const ACTION_LABELS: Record<RowAction, string> = {
  edit: 'Edit',
  reset: 'Reset password',
  deactivate: 'Deactivate',
  reactivate: 'Reactivate',
};

export function EmployeeTable({
  employees,
  manage,
  actionsFor,
  onSelect,
  onAction,
}: {
  employees: Employee[];
  manage: boolean;
  actionsFor: (employee: FullEmployee) => RowAction[];
  onSelect: (employee: Employee) => void;
  onAction: (action: RowAction, employee: FullEmployee) => void;
}) {
  return (
    <TableScroll label="Employee directory">
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th scope="col">Position</th>
          <th scope="col">Department</th>
          <th scope="col">Manager</th>
          <th scope="col">Email</th>
          {manage && <th scope="col">Status</th>}
          {manage && (
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {employees.map((employee) => (
          <tr key={employee.id} className="[&>td]:!align-middle">
            <td>
              <div className="flex items-center gap-2">
                <Avatar person={employee} />
                <Button variant="link" className="h-auto p-0" onClick={() => onSelect(employee)}>
                  {employee.name}
                </Button>
              </div>
            </td>
            <td>{employee.position}</td>
            <td>{employee.departmentName ?? '-'}</td>
            <td>{employee.managerName ?? '-'}</td>
            <td>{employee.email}</td>
            {manage && (
              <td>{employee.access === 'full' && EMPLOYEE_STATUS_LABELS[employee.status]}</td>
            )}
            {manage && (
              <td>
                {employee.access === 'full' && (
                  <div className="flex gap-2">
                    {actionsFor(employee).map((action) => (
                      <Button
                        key={action}
                        variant="outline"
                        size="sm"
                        aria-label={`${ACTION_LABELS[action]} ${employee.name}`}
                        onClick={() => onAction(action, employee)}
                      >
                        {ACTION_LABELS[action]}
                      </Button>
                    ))}
                  </div>
                )}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </TableScroll>
  );
}
