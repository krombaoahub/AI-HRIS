import {
  assignableRoles,
  CreateEmployeeSchema,
  UpdateEmployeeSchema,
  type Department,
  type FullEmployee,
} from '@app/shared';
import { createEmployee, updateEmployee } from '@/api/employees';
import { useCurrentUser } from '@/auth/useAuth';
import { AppDialog } from '@/components/AppDialog';
import { Form } from '@/components/Form';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { changedFields, employeeBody, formValues } from './employeeForm';
import { EmployeeFields } from './EmployeeFields';

/** Adds an employee, or edits `employee`. */
export function EmployeeDialog({
  employee,
  departments,
  close,
  done,
  notFound,
}: DialogActions & { employee: FullEmployee | null; departments: Department[] }) {
  const { user } = useCurrentUser();
  const { values, errors, set, validate } = useForm(formValues(employee));
  const { pending, error, run } = useSubmit();

  function send(change: () => Promise<unknown>, message: string) {
    void run(
      async () => {
        await change();
        await done(message);
      },
      { onNotFound: notFound },
    );
  }

  function submit() {
    const { temporaryPassword } = values;
    if (!employee) {
      const body = validate(CreateEmployeeSchema, { ...employeeBody(values), temporaryPassword });
      if (body) send(() => createEmployee(body), 'Employee added.');
      return;
    }
    const body = validate(UpdateEmployeeSchema, employeeBody(values));
    if (!body) return;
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
          errors={errors}
          set={set}
          employee={employee}
          departments={departments}
          roles={assignableRoles(user.role)}
          isSelf={employee?.id === user.id}
        />
      </Form>
    </AppDialog>
  );
}
