import type { Department, FullEmployee, Role } from '@app/shared';
import { Field } from '@/components/Field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { FieldErrors } from '@/hooks/useForm';
import { ROLE_LABELS } from '@/labels';
import type { DependentFields, EmployeeValues } from './employeeForm';
import { ManagerField } from './ManagerField';
import { PositionField } from './PositionField';

const IDENTITY_FIELDS = [
  ['name', 'Name', 'text'],
  ['email', 'Email', 'email'],
  ['username', 'Username', 'text'],
] as const;

const CONTACT_FIELDS = [
  ['hireDate', 'Hire date', 'date'],
  ['phone', 'Phone', 'tel'],
] as const;

export function EmployeeFields({
  values,
  fields,
  errors,
  set,
  onDepartmentChange,
  employee,
  departments,
  roles,
  isSelf,
}: {
  values: EmployeeValues;
  fields: DependentFields;
  errors: FieldErrors;
  set: <K extends keyof EmployeeValues>(field: K, value: EmployeeValues[K]) => void;
  onDepartmentChange: (departmentId: string) => void;
  employee: FullEmployee | null;
  departments: Department[];
  roles: Role[];
  isSelf: boolean;
}) {
  // Keeps the stored department shown while the list loads.
  const storedId = employee?.departmentId;
  const unlisted =
    storedId && !departments.some((department) => department.id === storedId)
      ? [{ id: storedId, name: employee?.departmentName ?? 'Current department' }]
      : [];

  function textFields(list: typeof IDENTITY_FIELDS | typeof CONTACT_FIELDS) {
    return list.map(([name, label, type]) => (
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
    ));
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {textFields(IDENTITY_FIELDS)}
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
            required
            value={values.departmentId}
            onChange={(e) => onDepartmentChange(e.target.value)}
          >
            <option value="">Choose a department</option>
            {[...unlisted, ...departments].map((department) => (
              <option key={department.id} value={department.id}>
                {department.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <PositionField
        values={values}
        fields={fields}
        error={errors.position}
        onChange={(position) => set('position', position)}
      />
      <ManagerField
        fields={fields}
        storedName={employee?.managerName ?? null}
        error={errors.managerId}
        onChange={(managerId) => set('managerId', managerId)}
      />
      {textFields(CONTACT_FIELDS)}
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
    </div>
  );
}
