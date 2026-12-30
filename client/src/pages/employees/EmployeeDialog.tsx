import {
  assignableRoles,
  CreateEmployeeSchema,
  UpdateEmployeeSchema,
  type Department,
  type ErrorCode,
  type FullEmployee,
} from '@app/shared';
import type { z } from 'zod';
import { createEmployee, listEmployees, updateEmployee } from '@/api/employees';
import { useCurrentUser } from '@/auth/useAuth';
import { AppDialog } from '@/components/AppDialog';
import { Form } from '@/components/Form';
import { LoadError } from '@/components/LoadError';
import type { DialogActions } from '@/hooks/useDialogs';
import { fieldErrorsOf, useForm } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { useSubmit } from '@/hooks/useSubmit';
import { changedFields, dependentFields, employeeBody, formValues } from './employeeForm';
import { EmployeeFields } from './EmployeeFields';

/** Refusals that mean someone else changed a department meanwhile. */
const OUTDATED_CODES: ReadonlyArray<ErrorCode | null> = [
  'INVALID_POSITION',
  'DEPARTMENT_REQUIRED',
  'INVALID_MANAGER',
];

/** Adds an employee, or edits `employee`. */
export function EmployeeDialog({
  employee,
  departments,
  reloadDepartments,
  close,
  done,
  notFound,
}: DialogActions & {
  employee: FullEmployee | null;
  departments: Department[];
  reloadDepartments: () => Promise<void>;
}) {
  const { user } = useCurrentUser();
  const { values, errors, set, setValues, setErrors } = useForm(formValues(employee));
  const { pending, error, run } = useSubmit();
  const people = useResource(() => listEmployees(), 'managers');
  const fullPeople = people.data?.flatMap((person) => (person.access === 'full' ? [person] : []));
  const fields = dependentFields(values, employee, departments, fullPeople);

  function send(change: () => Promise<unknown>, message: string) {
    void run(
      async () => {
        await change();
        await done(message);
      },
      {
        onNotFound: notFound,
        onError: (failure) => {
          if (!OUTDATED_CODES.includes(failure.code)) return;
          void reloadDepartments();
          void people.reload();
        },
      },
    );
  }

  /** What the schema cannot know about the manager. */
  function managerProblem(): string | undefined {
    if (!fields.peopleLoaded) return 'The managers are not loaded yet';
    if (fields.rule.kind === 'choice' && !fields.managerId) return 'Manager is required';
    return undefined;
  }

  /** Returns the parsed body, or null after showing every field error. */
  function check<S extends z.ZodTypeAny>(schema: S, body: unknown): z.output<S> | null {
    const result = schema.safeParse(body);
    const problem = managerProblem();
    const found = result.success ? {} : fieldErrorsOf(result.error);
    setErrors(problem ? { ...found, managerId: problem } : found);
    return result.success && !problem ? result.data : null;
  }

  function changeDepartment(departmentId: string) {
    // Kept if the new department has it; without one, the stored position is shown.
    const kept = { ...values, departmentId, position: fields.position };
    const position = departmentId
      ? dependentFields(kept, employee, departments, fullPeople).position
      : (employee?.position ?? '');
    setValues({ ...values, departmentId, position });
  }

  function submit() {
    const draft = employeeBody(values, fields);
    if (!employee) {
      const { temporaryPassword } = values;
      const body = check(CreateEmployeeSchema, { ...draft, temporaryPassword });
      if (body) send(() => createEmployee(body), 'Employee added.');
      return;
    }
    // Unchanged fields are left out before validating: an older record may not pass.
    const edited = changedFields(draft, employee);
    if (Object.keys(edited).length === 0) {
      const problem = managerProblem();
      if (problem) setErrors({ managerId: problem });
      else close();
      return;
    }
    const body = check(UpdateEmployeeSchema, edited);
    if (!body) return;
    // Again after parsing, which trims and lower-cases.
    const changes = changedFields(body, employee);
    if (Object.keys(changes).length === 0) close();
    else send(() => updateEmployee(employee.id, changes), 'Employee updated.');
  }

  return (
    <AppDialog
      title={employee ? 'Edit employee' : 'Add employee'}
      description={
        employee ? employee.name : 'They must change the temporary password at first sign-in.'
      }
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <EmployeeFields
          values={values}
          fields={fields}
          errors={errors}
          set={set}
          onDepartmentChange={changeDepartment}
          employee={employee}
          departments={departments}
          roles={assignableRoles(user.role)}
          isSelf={employee?.id === user.id}
        />
        {people.error && (
          <LoadError message={people.error.message} onRetry={() => void people.reload()} />
        )}
      </Form>
    </AppDialog>
  );
}
