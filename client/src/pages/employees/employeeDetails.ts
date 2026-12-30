import type { Employee } from '@app/shared';
import type { Detail } from '@/components/DetailList';
import { EMPLOYEE_STATUS_LABELS, ROLE_LABELS } from '@/labels';
import { formatDate } from '@/lib/format';

/** A basic record has no role, phone, hire date or status to show. */
export function employeeDetails(employee: Employee): Detail[] {
  const details: Detail[] = [
    ['Name', employee.name],
    ['Email', employee.email],
    ['Position', employee.position],
    ['Department', employee.departmentName ?? 'None'],
    ['Manager', employee.managerName ?? 'None'],
  ];
  if (employee.access === 'full') {
    details.push(
      ['Role', ROLE_LABELS[employee.role]],
      ['Status', EMPLOYEE_STATUS_LABELS[employee.status]],
      ['Hire date', formatDate(employee.hireDate)],
      ['Phone', employee.phone || 'None'],
    );
  }
  return details;
}
