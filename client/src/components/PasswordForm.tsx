import { ChangePasswordSchema } from '@app/shared';
import { useState } from 'react';
import { changePassword } from '@/api/auth';
import { useAuth } from '@/auth/useAuth';
import { Input } from '@/components/ui/input';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { Field } from './Field';
import { Form } from './Form';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

export function PasswordForm() {
  const { refresh } = useAuth();
  const { values, errors, set, setValues, setErrors, validate } = useForm(EMPTY);
  const { pending, error, run } = useSubmit();
  const [message, setMessage] = useState('');

  function submit() {
    setMessage('');
    const { currentPassword, newPassword, confirm } = values;
    const body = validate(ChangePasswordSchema, { currentPassword, newPassword });
    if (confirm !== newPassword) {
      setErrors((previous) => ({ ...previous, confirm: 'Passwords do not match' }));
      return;
    }
    if (!body) return;
    void run(async () => {
      await changePassword(body);
      setValues(EMPTY);
      setMessage('Password changed.');
      await refresh();
    });
  }

  return (
    <div className="space-y-3">
      <p role="status" className="text-sm font-medium text-success-strong empty:hidden">
        {message}
      </p>
      <Form
        onSubmit={submit}
        submitLabel="Change password"
        pending={pending}
        error={error}
      >
        <Field label="Current password" error={errors.currentPassword}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={values.currentPassword}
              onChange={(event) => set('currentPassword', event.target.value)}
            />
          )}
        </Field>
        <Field label="New password" error={errors.newPassword}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.newPassword}
              onChange={(event) => set('newPassword', event.target.value)}
            />
          )}
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="new-password"
              value={values.confirm}
              onChange={(event) => set('confirm', event.target.value)}
            />
          )}
        </Field>
      </Form>
    </div>
  );
}
