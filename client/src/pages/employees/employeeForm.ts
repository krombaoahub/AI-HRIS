import type { FullEmployee, UpdateEmployeeDTO } from '@app/shared';

export function formValues(employee: FullEmployee | null) {
  return {
    name: employee?.name ?? '',
    email: employee?.email ?? '',
    username: employee?.username ?? '',
    role: employee?.role ?? 'employee',
    position: employee?.position ?? '',
    departmentId: employee?.departmentId ?? '',
    managerId: employee?.managerId ?? '',
    hireDate: employee?.hireDate ?? '',
    phone: employee?.phone ?? '',
    temporaryPassword: '',
  };
}

export type EmployeeValues = ReturnType<typeof formValues>;

/** The request body before validation: empty selects mean none. */
export function employeeBody({ temporaryPassword: _password, ...values }: EmployeeValues) {
  return {
    ...values,
    departmentId: values.departmentId || null,
    managerId: values.managerId || null,
  };
}

/** Only the fields that differ from the stored record. */
export function changedFields(
  body: UpdateEmployeeDTO,
  original: FullEmployee,
): UpdateEmployeeDTO {
  const changes = Object.entries(body).filter(
    ([field, value]) => value !== original[field as keyof UpdateEmployeeDTO],
  );
  return Object.fromEntries(changes);
}
