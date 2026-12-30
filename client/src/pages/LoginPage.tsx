import { LoginSchema } from '@app/shared';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/auth/useAuth';
import { Field } from '@/components/Field';
import { Form } from '@/components/Form';
import { PageHeading } from '@/components/PageHeading';
import { SessionScreen } from '@/components/SessionScreen';
import { Input } from '@/components/ui/input';
import { useForm } from '@/hooks/useForm';
import { useSubmit } from '@/hooks/useSubmit';
import { AuthShell } from './AuthShell';

/** Only an in-app path: never another site. */
function returnPath(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) return '/';
  const { from } = state;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/';
}

export function LoginPage() {
  const { state, signIn } = useAuth();
  const location = useLocation();
  const { values, errors, set, validate } = useForm({ identifier: '', password: '' });
  const { pending, error, run } = useSubmit();

  if (state.status === 'loading' || state.status === 'error') return <SessionScreen />;
  if (state.status === 'signedIn') return <Navigate to={returnPath(location.state)} replace />;

  function submit() {
    const body = validate(LoginSchema);
    if (body) void run(() => signIn(body));
  }

  return (
    <AuthShell>
      <PageHeading title="Sign in" />
      {state.reason === 'ended' && (
        <p role="status" className="rounded-md border border-warning bg-warning-subtle px-3 py-2 text-sm text-warning-strong">
          Your session has ended. Please sign in again.
        </p>
      )}
      <Form onSubmit={submit} submitLabel="Sign in" pending={pending} error={error}>
        <Field label="Email or username" error={errors.identifier}>
          {(props) => (
            <Input
              {...props}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={values.identifier}
              onChange={(event) => set('identifier', event.target.value)}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password}>
          {(props) => (
            <Input
              {...props}
              type="password"
              autoComplete="current-password"
              value={values.password}
              onChange={(event) => set('password', event.target.value)}
            />
          )}
        </Field>
      </Form>
    </AuthShell>
  );
}
