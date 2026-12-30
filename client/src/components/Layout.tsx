import { Briefcase } from 'lucide-react';
import { Outlet } from 'react-router-dom';
import { useAuth } from '@/auth/useAuth';
import { Alert } from '@/components/ui/alert';
import { useSubmit } from '@/hooks/useSubmit';
import { MobileMenu } from './MobileMenu';
import { SidebarContent } from './SidebarContent';

function Brand() {
  return (
    <p className="flex items-center gap-2 text-lg font-bold">
      <Briefcase aria-hidden="true" className="h-5 w-5" />
      HRIS
    </p>
  );
}

export function Layout() {
  const { signOut } = useAuth();
  const { pending, error, run } = useSubmit();
  const onSignOut = () => void run(signOut);

  return (
    <div className="min-h-screen bg-muted/40 lg:flex">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-background px-4 py-2 focus:not-sr-only focus:absolute focus:left-2 focus:top-2"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r bg-background p-4 lg:flex">
        <Brand />
        <div className="flex-1">
          <SidebarContent onSignOut={onSignOut} signingOut={pending} />
        </div>
      </aside>
      <header className="flex items-center justify-between border-b bg-background p-3 lg:hidden">
        <Brand />
        <MobileMenu>
          {(close) => (
            <SidebarContent onNavigate={close} onSignOut={onSignOut} signingOut={pending} />
          )}
        </MobileMenu>
      </header>
      <main id="content" tabIndex={-1} className="min-w-0 flex-1 space-y-5 p-4 sm:p-6 lg:p-8">
        {error && <Alert variant="destructive">{error}</Alert>}
        <Outlet />
      </main>
    </div>
  );
}
