import { ResetPasswordSchema, type FullEmployee } from '@app/shared';
import { resetPassword } from '@/api/employees';
import { AppDialog } from '@/components/AppDialog';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Input } from '@/components/ui/input';
import type { DialogActions } from '@/hooks/useDialogs';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';

export function ResetPasswordDialog({
  employee,
  close,
  done,
  notFound,
}: DialogActions & { employee: FullEmployee }) {
  const { values, errors, set, validate } = useForm({ temporaryPassword: '' });
  const { pending, error, run } = useSubmit();

  function submit() {
    const body = validate(ResetPasswordSchema);
    if (!body) return;
    void run(
      async () => {
        await resetPassword(employee.id, body);
        await done('Password reset.');
      },
      { onNotFound: notFound },
    );
  }

  return (
    <AppDialog
      title="Reset password"
      description={`${employee.name} is signed out and must change it at next sign-in.`}
      pending={pending}
      onClose={close}
    >
      <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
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
      </Form>
    </AppDialog>
  );
}
