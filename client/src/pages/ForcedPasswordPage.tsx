import { useAuth } from '@/auth/useAuth';
import { PageHeading } from '@/components/PageHeading';
import { PasswordForm } from '@/components/PasswordForm';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useSubmit } from '@/hooks/useSubmit';
import { AuthShell } from './AuthShell';

/** Replaces every page until the temporary password is changed. */
export function ForcedPasswordPage() {
  const { signOut } = useAuth();
  const { pending, error, run } = useSubmit();
  return (
    <AuthShell>
      <PageHeading title="Change password" />
      <p className="text-sm">Change your temporary password to continue.</p>
      {error && <Alert variant="destructive">{error}</Alert>}
      <PasswordForm />
      <Button variant="link" disabled={pending} onClick={() => void run(signOut)}>
        Sign out
      </Button>
    </AuthShell>
  );
}
