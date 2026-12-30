import {
  canHaveReports,
  managerRule,
  type Department,
  type FullEmployee,
  type ManagerRule,
} from '@app/shared';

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

export interface ManagerOption {
  id: string;
  name: string;
  subtitle?: string;
}

/** What "Position" and "Manager" offer and show, which follows from the other fields. */
export interface DependentFields {
  department: Department | undefined;
  positionOptions: string[];
  /** The shown position; empty when nothing valid is chosen. */
  position: string;
  peopleLoaded: boolean;
  rule: ManagerRule;
  managers: ManagerOption[];
  /** The shown manager; empty for none or not chosen. */
  managerId: string;
}

function toOption(person: FullEmployee): ManagerOption {
  return {
    id: person.id,
    name: person.name,
    subtitle: [person.position, person.departmentName].filter(Boolean).join(' · '),
  };
}

function managerOptions(
  rule: ManagerRule,
  employee: FullEmployee | null,
  people: FullEmployee[],
): ManagerOption[] {
  if (rule.kind !== 'free') {
    const ids = rule.kind === 'fixed' ? [rule.managerId] : rule.managerIds;
    return people.filter((person) => ids.includes(person.id)).map(toOption);
  }
  const options = people
    .filter(
      (person) =>
        person.status === 'active' && canHaveReports(person.role) && person.id !== employee?.id,
    )
    .map(toOption);
  // The stored manager stays selectable even when not among them.
  if (employee?.managerId && !options.some((option) => option.id === employee.managerId)) {
    options.unshift({ id: employee.managerId, name: employee.managerName ?? 'Current manager' });
  }
  return options;
}

/** `people` is everyone who is active, or undefined while not loaded. */
export function dependentFields(
  values: EmployeeValues,
  employee: FullEmployee | null,
  departments: Department[],
  people: FullEmployee[] | undefined,
): DependentFields {
  const department = departments.find((item) => item.id === values.departmentId);

  const listed = department?.positions ?? [];
  const stored = employee?.position ?? '';
  // A position from before the lists stays selectable in the stored department.
  const keepStored =
    values.departmentId === (employee?.departmentId ?? '') && stored && !listed.includes(stored);
  const positionOptions = keepStored ? [...listed, stored] : listed;
  // Without a department the field is disabled and shows the stored position.
  const position =
    !values.departmentId || positionOptions.includes(values.position) ? values.position : '';

  const rule = managerRule(
    { id: employee?.id ?? null, role: values.role, departmentId: values.departmentId || null },
    people ?? [],
  );
  const managers = people ? managerOptions(rule, employee, people) : [];
  let managerId = values.managerId;
  if (rule.kind === 'fixed') managerId = rule.managerId;
  else if (people && !managers.some((option) => option.id === managerId)) managerId = '';

  return {
    department,
    positionOptions,
    position,
    peopleLoaded: people !== undefined,
    rule,
    managers,
    managerId,
  };
}

/** The request body before validation, with what is shown: empty selects mean none. */
export function employeeBody(
  { temporaryPassword: _password, ...values }: EmployeeValues,
  { position, managerId }: DependentFields,
) {
  return {
    ...values,
    position,
    departmentId: values.departmentId || null,
    managerId: managerId || null,
  };
}

/** Only the fields that differ from the stored record. */
export function changedFields<T extends object>(body: T, original: FullEmployee): Partial<T> {
  const stored: Partial<Record<string, unknown>> = original;
  const changes = Object.entries(body).filter(([field, value]) => value !== stored[field]);
  return Object.fromEntries(changes) as Partial<T>;
}
