import { UpdateProfileSchema, type CurrentUser } from '@app/shared';
import { updateProfile } from '@/api/auth';
import { useAuth } from '@/auth/useAuth';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { PasswordForm } from '@/components/PasswordForm';
import { Section } from '@/components/Section';
import { Input } from '@/components/ui/input';
import { useForm } from '@/hooks/useForm';
import type { Notice } from '@/hooks/useNotice';
import { useSubmit } from '@/hooks/useSubmit';
import { ProfilePictureSection } from './ProfilePictureSection';

function PhoneForm({ user, onSaved }: { user: CurrentUser['user']; onSaved: () => void }) {
  const { setCurrent } = useAuth();
  const { values, errors, set, validate } = useForm({ phone: user.phone });
  const { pending, error, run } = useSubmit();

  function submit() {
    const body = validate(UpdateProfileSchema);
    if (!body) return;
    void run(async () => {
      setCurrent(await updateProfile(body));
      onSaved();
    });
  }

  return (
    <Form onSubmit={submit} submitLabel="Save" pending={pending} error={error}>
      <Field label="Phone" error={errors.phone}>
        {(props) => (
          <Input
            {...props}
            type="tel"
            autoComplete="tel"
            value={values.phone}
            onChange={(e) => set('phone', e.target.value)}
          />
        )}
      </Field>
    </Form>
  );
}

export function AccountSettings({ user, notice }: { user: CurrentUser['user']; notice: Notice }) {
  return (
    <div className="space-y-4">
      <ProfilePictureSection user={user} notice={notice} />
      <Section title="Phone number">
        <PhoneForm user={user} onSaved={() => notice.showSuccess('Profile saved.')} />
      </Section>
      <Section title="Password">
        <PasswordForm />
      </Section>
    </div>
  );
}
