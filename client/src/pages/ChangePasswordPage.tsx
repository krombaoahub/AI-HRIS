import { PageHeading } from '@/components/PageHeading';
import { PasswordForm } from '@/components/PasswordForm';
import { Card, CardContent } from '@/components/ui/card';

export function ChangePasswordPage() {
  return (
    <>
      <PageHeading title="Change password" />
      <Card className="max-w-md">
        <CardContent className="pt-4 sm:pt-5">
          <PasswordForm />
        </CardContent>
      </Card>
    </>
  );
}
