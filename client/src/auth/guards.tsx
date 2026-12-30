import { can, type Permission } from '@app/shared';
import { Fragment } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { SessionScreen } from '@/components/SessionScreen';
import { ForcedPasswordPage } from '@/pages/ForcedPasswordPage';
import { NoAccessPage } from '@/pages/NoAccessPage';
import { useAuth, useCurrentUser } from './useAuth';

export function RequireAuth() {
  const { state } = useAuth();
  const location = useLocation();

  if (state.status === 'loading' || state.status === 'error') return <SessionScreen />;
  if (state.status === 'signedOut') {
    // After a deliberate sign-out the next person must not land on this page.
    const from =
      state.reason === 'signedOut'
        ? undefined
        : `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (state.current.mustChangePassword) return <ForcedPasswordPage />;
  // The key drops all loaded data when the user changes.
  return (
    <Fragment key={state.current.user.id}>
      <Outlet />
    </Fragment>
  );
}

export function RequirePermission({ permission }: { permission: Permission }) {
  const { user } = useCurrentUser();
  return can(user.role, permission) ? <Outlet /> : <NoAccessPage />;
}
