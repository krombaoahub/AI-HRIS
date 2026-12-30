import {
  CorrectAttendanceEntrySchema,
  CreateAttendanceEntrySchema,
  type AttendanceEntry,
} from '@app/shared';
import { correctAttendanceEntry, createAttendanceEntry } from '@/api/attendance';
import { listEmployees } from '@/api/employees';
import { useCurrentUser } from '@/auth/useAuth';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { LoadError } from '@/components/LoadError';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { useSubmit } from '@/hooks/useSubmit';
import { entryTimes, entryValues } from '@/lib/attendanceForm';

const TIME_FIELDS = [
  ['dateIn', 'Date in', 'date'],
  ['timeIn', 'Time in', 'time'],
  ['dateOut', 'Date out', 'date'],
  ['timeOut', 'Time out', 'time'],
] as const;

function EmployeeField({
  value,
  error,
  onChange,
}: {
  value: string;
  error?: string;
  onChange: (id: string) => void;
}) {
  const { user } = useCurrentUser();
  const employees = useResource(() => listEmployees(), 'entry-employees');
  if (employees.error) {
    return <LoadError message={employees.error.message} onRetry={() => void employees.reload()} />;
  }
  return (
    <Field label="Employee" error={error}>
      {(props) => (
        <NativeSelect {...props} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{employees.data ? 'Choose an employee' : 'Loading...'}</option>
          {employees.data
            ?.filter((employee) => employee.id !== user.id)
            .map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
        </NativeSelect>
      )}
    </Field>
  );
}

/** Adds an entry, or corrects `entry`. */
export function EntryDialog({
  entry,
  close,
  done,
  notFound,
}: DialogActions & { entry: AttendanceEntry | null }) {
  const { companyTimeZone } = useCurrentUser();
  const initial = entryValues(entry, companyTimeZone);
  const { values, errors, set, setErrors, validate } = useForm(initial);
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
    const { times, errors: missing } = entryTimes(
      values,
      companyTimeZone,
      entry ? initial : undefined,
    );
    const { employeeId, reason } = values;
    if (entry) {
      const body = validate(CorrectAttendanceEntrySchema, { ...times, reason });
      setErrors((previous) => ({ ...previous, ...missing }));
      if (body && Object.keys(missing).length === 0) {
        send(() => correctAttendanceEntry(entry.id, body), 'Entry corrected.');
      }
    } else {
      const body = validate(CreateAttendanceEntrySchema, { employeeId, ...times, reason });
      // The field messages for dates and times are clearer than the schema's.
      setErrors(({ timeIn: _in, timeOut: _out, ...rest }) => ({ ...rest, ...missing }));
      if (body) send(() => createAttendanceEntry(body), 'Entry added.');
    }
  }

  return (
    <AppDialog
      title={entry ? 'Correct entry' : 'Add entry'}
      description={
        entry
          ? `Attendance of ${entry.employeeName}, in company time.`
          : 'For a day without a time in. Times are in company time.'
      }
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        {errors.form && <p className="text-sm text-destructive-strong">{errors.form}</p>}
        {!entry && (
          <EmployeeField
            value={values.employeeId}
            error={errors.employeeId}
            onChange={(id) => set('employeeId', id)}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {TIME_FIELDS.map(([name, label, type]) => (
            <Field key={name} label={label} error={errors[name]}>
              {(props) => (
                <Input
                  {...props}
                  type={type}
                  value={values[name]}
                  onChange={(e) => set(name, e.target.value)}
                />
              )}
            </Field>
          ))}
        </div>
        <Field label="Reason" error={errors.reason}>
          {(props) => (
            <Input {...props} value={values.reason} onChange={(e) => set('reason', e.target.value)} />
          )}
        </Field>
      </Form>
    </AppDialog>
  );
}
