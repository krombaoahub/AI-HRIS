import { canHaveReports, type Department, type FullEmployee, type Role } from '@app/shared';
import { listEmployees } from '@/api/employees';
import { Field } from '@/components/Field';
import { LoadError } from '@/components/LoadError';
import { SubtitleSelect } from '@/components/SubtitleSelect';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { FieldErrors } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { ROLE_LABELS } from '@/labels';
import type { EmployeeValues } from './employeeForm';

const TEXT_FIELDS = [
  ['name', 'Name', 'text'],
  ['email', 'Email', 'email'],
  ['username', 'Username', 'text'],
  ['position', 'Position', 'text'],
  ['hireDate', 'Hire date', 'date'],
  ['phone', 'Phone', 'tel'],
] as const;

export function EmployeeFields({
  values,
  errors,
  set,
  employee,
  departments,
  roles,
  isSelf,
}: {
  values: EmployeeValues;
  errors: FieldErrors;
  set: <K extends keyof EmployeeValues>(field: K, value: EmployeeValues[K]) => void;
  employee: FullEmployee | null;
  departments: Department[];
  roles: Role[];
  isSelf: boolean;
}) {
  const people = useResource(() => listEmployees(), 'managers');
  const managers = (people.data ?? []).filter(
    (person) =>
      person.access === 'full' && canHaveReports(person.role) && person.id !== employee?.id,
  );
  // Keeps the stored manager selectable while the list loads.
  const current =
    employee?.managerId && !managers.some((person) => person.id === employee.managerId)
      ? { id: employee.managerId, name: employee.managerName ?? 'Current manager' }
      : null;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {TEXT_FIELDS.map(([name, label, type]) => (
        <Field key={name} label={label} error={errors[name]}>
          {(props) => (
            <Input
              {...props}
              type={type}
              autoComplete="off"
              autoCapitalize={name === 'username' ? 'none' : undefined}
              spellCheck={name === 'username' ? false : undefined}
              value={values[name]}
              onChange={(e) => set(name, e.target.value)}
            />
          )}
        </Field>
      ))}
      <Field label="Role" error={errors.role}>
        {(props) => (
          <NativeSelect
            {...props}
            value={values.role}
            disabled={isSelf}
            onChange={(e) =>
              set('role', roles.find((role) => role === e.target.value) ?? values.role)
            }
          >
            {roles.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label="Department" error={errors.departmentId}>
        {(props) => (
          <NativeSelect
            {...props}
            value={values.departmentId}
            onChange={(e) => set('departmentId', e.target.value)}
          >
            <option value="">None</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label="Manager" error={errors.managerId}>
        {(props) => (
          <SubtitleSelect
            {...props}
            value={values.managerId}
            onChange={(id) => set('managerId', id)}
            options={[
              { value: '', label: 'None' },
              ...(current ? [{ value: current.id, label: current.name }] : []),
              ...managers.map((person) => ({
                value: person.id,
                label: person.name,
                subtitle: [person.position, person.departmentName].filter(Boolean).join(' · '),
              })),
            ]}
          />
        )}
      </Field>
      {!employee && (
        <Field label="Temporary password" error={errors.temporaryPassword}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.temporaryPassword}
              onChange={(e) => set('temporaryPassword', e.target.value)}
            />
          )}
        </Field>
      )}
      {people.error && (
        <div className="sm:col-span-2">
          <LoadError message={people.error.message} onRetry={() => void people.reload()} />
        </div>
      )}
    </div>
  );
}
