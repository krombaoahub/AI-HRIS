import { LogOut, UserRound } from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useCurrentUser } from '@/auth/useAuth';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '@/labels';
import { cn } from '@/lib/utils';
import { Avatar } from './Avatar';
import { navItemsFor } from './navigation';
import { ThemeToggle } from './ThemeToggle';

const linkClass =
  'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';

export function SidebarContent({
  onNavigate,
  onSignOut,
  signingOut,
}: {
  onNavigate?: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  const { user } = useCurrentUser();
  return (
    <div className="flex h-full flex-col gap-4">
      <nav aria-label="Main">
        <ul className="space-y-1">
          {navItemsFor(user.role).map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(linkClass, isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')
                }
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto space-y-2 border-t pt-4 [overflow-wrap:anywhere]">
        <div className="flex items-center gap-3 px-3">
          <Avatar person={user} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">{user.name}</p>
            <p className="text-xs text-muted-foreground">{ROLE_LABELS[user.role]}</p>
          </div>
        </div>
        <Link to="/profile" onClick={onNavigate} className={cn(linkClass, 'hover:bg-accent')}>
          <UserRound aria-hidden="true" className="h-4 w-4" />
          My profile
        </Link>
        <ThemeToggle className="w-full" />
        <Button variant="outline" className="w-full" onClick={onSignOut} disabled={signingOut}>
          <LogOut aria-hidden="true" />
          Sign out
        </Button>
      </div>
    </div>
  );
}
