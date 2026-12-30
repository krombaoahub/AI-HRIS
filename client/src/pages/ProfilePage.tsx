import { UpdateProfileSchema, type CurrentUser } from '@app/shared';
import { updateProfile } from '@/api/auth';
import { useAuth, useCurrentUser } from '@/auth/useAuth';
import { DetailList } from '@/components/DetailList';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { PasswordForm } from '@/components/PasswordForm';
import { Section } from '@/components/Section';
import { Input } from '@/components/ui/input';
import { useForm } from '@/hooks/useForm';
import { useNotice } from '@/hooks/useNotice';
import { useSubmit } from '@/hooks/useSubmit';
import { employeeDetails } from './employees/employeeDetails';
import { ProfilePictureSection } from './profile/ProfilePictureSection';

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

export function ProfilePage() {
  const { user } = useCurrentUser();
  const notice = useNotice();
  return (
    <>
      <PageHeading title="My profile" />
      <Notices notice={notice} />
      <div className="grid gap-4 md:grid-cols-2">
        <Section title="My record">
          <DetailList details={employeeDetails(user)} />
        </Section>
        <div className="space-y-4">
          <ProfilePictureSection user={user} notice={notice} />
          <Section title="Contact">
            <PhoneForm user={user} onSaved={() => notice.showSuccess('Profile saved.')} />
          </Section>
          <Section title="Password">
            <PasswordForm />
          </Section>
        </div>
      </div>
    </>
  );
}
