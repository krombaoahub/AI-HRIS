import {
  countLeaveDays,
  CreateLeaveRequestSchema,
  DayPartSchema,
  isRealDate,
  LeaveTypeSchema,
  type DayPart,
} from '@app/shared';
import { listHolidays } from '@/api/holidays';
import { createLeaveRequest } from '@/api/leave';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { useSubmit } from '@/hooks/useSubmit';
import { DAY_PART_LABELS, LEAVE_TYPE_LABELS } from '@/labels';

/** A preview only: the server's count is final. */
function useEstimate(startDate: string, endDate: string, dayPart: DayPart): string {
  const valid =
    isRealDate(startDate) &&
    isRealDate(endDate) &&
    startDate <= endDate &&
    startDate.slice(0, 4) === endDate.slice(0, 4);
  const year = valid ? Number(startDate.slice(0, 4)) : 0;
  const holidays = useResource(
    () => (year ? listHolidays(year) : Promise.resolve([])),
    String(year),
  );
  if (!valid || !holidays.data) return '';
  const dates = new Set(holidays.data.map((holiday) => holiday.date));
  const days = countLeaveDays({ startDate, endDate, dayPart }, dates);
  return `${days} working ${days === 1 ? 'day' : 'days'}`;
}

export function RequestLeaveDialog({ close, done, notFound }: DialogActions) {
  const { values, errors, set, validate } = useForm({
    type: 'vacation',
    startDate: '',
    endDate: '',
    dayPart: 'full',
    reason: '',
  });
  const { pending, error, run } = useSubmit();
  const dayPart = DayPartSchema.parse(values.dayPart);
  const estimate = useEstimate(values.startDate, values.endDate, dayPart);

  function submit() {
    const body = validate(CreateLeaveRequestSchema);
    if (!body) return;
    void run(
      async () => {
        await createLeaveRequest(body);
        await done('Leave request sent.');
      },
      { onNotFound: notFound },
    );
  }

  return (
    <AppDialog
      title="Request leave"
      description="Your request is sent for approval."
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Submit request" pending={pending} error={error}>
        <Field label="Type" error={errors.type}>
          {(props) => (
            <NativeSelect {...props} value={values.type} onChange={(e) => set('type', e.target.value)}>
              {LeaveTypeSchema.options.map((type) => (
                <option key={type} value={type}>
                  {LEAVE_TYPE_LABELS[type]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Start date" error={errors.startDate}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
            )}
          </Field>
          <Field label="End date" error={errors.endDate}>
            {(props) => (
              <Input
                {...props}
                type="date"
                value={values.endDate}
                onChange={(e) => set('endDate', e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Day part" error={errors.dayPart}>
          {(props) => (
            <NativeSelect
              {...props}
              value={values.dayPart}
              onChange={(e) => set('dayPart', e.target.value)}
            >
              {DayPartSchema.options.map((part) => (
                <option key={part} value={part}>
                  {DAY_PART_LABELS[part]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <p aria-live="polite" className="text-sm font-medium empty:hidden">
          {estimate}
        </p>
        <Field label="Reason" error={errors.reason}>
          {(props) => (
            <Textarea {...props} value={values.reason} onChange={(e) => set('reason', e.target.value)} />
          )}
        </Field>
      </Form>
    </AppDialog>
  );
}
