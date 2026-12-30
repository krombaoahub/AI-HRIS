import { AdjustLeaveBalanceSchema, BalanceLeaveTypeSchema } from '@app/shared';
import { useState } from 'react';
import { adjustLeaveBalance } from '@/api/leave';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { LEAVE_TYPE_LABELS } from '@/labels';
import { yearOptions } from '@/lib/format';
import { Field } from './Field';
import { Form } from './Form';
import { Input } from './ui/input';
import { NativeSelect } from './ui/native-select';

export function AdjustBalanceForm({
  employeeId,
  today,
  onSaved,
  onPending,
}: {
  employeeId: string;
  today: string;
  onSaved: () => Promise<void>;
  onPending?: (pending: boolean) => void;
}) {
  const initial = { type: 'vacation', year: today.slice(0, 4), days: '', reason: '' };
  const { values, errors, set, setValues, validate } = useForm(initial);
  const { pending, error, run } = useSubmit();
  const [message, setMessage] = useState('');

  function submit() {
    setMessage('');
    const body = validate(AdjustLeaveBalanceSchema, {
      employeeId,
      type: values.type,
      year: Number(values.year),
      // An empty box is a missing value, not zero.
      days: values.days === '' ? undefined : Number(values.days),
      reason: values.reason,
    });
    if (!body) return;
    onPending?.(true);
    void run(async () => {
      await adjustLeaveBalance(body);
      await onSaved();
      setValues(initial);
      setMessage('Balance updated.');
    }).finally(() => onPending?.(false));
  }

  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-semibold">Adjust balance</h3>
      <p role="status" className="text-sm font-medium text-success-strong empty:hidden">
        {message}
      </p>
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type" error={errors.type}>
            {(props) => (
              <NativeSelect
                {...props}
                value={values.type}
                onChange={(e) => set('type', e.target.value)}
              >
                {BalanceLeaveTypeSchema.options.map((type) => (
                  <option key={type} value={type}>
                    {LEAVE_TYPE_LABELS[type]}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Year" error={errors.year}>
            {(props) => (
              <NativeSelect
                {...props}
                value={values.year}
                onChange={(e) => set('year', e.target.value)}
              >
                {yearOptions(today).map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Days" error={errors.days}>
            {(props) => (
              <Input
                {...props}
                type="number"
                step="0.5"
                value={values.days}
                onChange={(e) => set('days', e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Reason" error={errors.reason}>
          {(props) => (
            <Input {...props} value={values.reason} onChange={(e) => set('reason', e.target.value)} />
          )}
        </Field>
      </Form>
    </section>
  );
}
