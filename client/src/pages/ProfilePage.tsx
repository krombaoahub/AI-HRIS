import { Link, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '@/auth/useAuth';
import { Avatar } from '@/components/Avatar';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { Button } from '@/components/ui/button';
import { useNotice } from '@/hooks/useNotice';
import { cn } from '@/lib/utils';
import { AccountSettings } from './profile/AccountSettings';
import { ProfileAbout } from './profile/ProfileAbout';
import { ProfileBanner } from './profile/ProfileBanner';
import { ProfileOverview } from './profile/ProfileOverview';

export function ProfilePage() {
  const { user } = useCurrentUser();
  const notice = useNotice();
  const [params] = useSearchParams();
  const managing = params.get('view') === 'account';

  return (
    // The negative margins undo the padding of <main>, so that the banner reaches its edges.
    <div className="-mx-4 -mt-4 sm:-mx-6 sm:-mt-6 lg:-mx-8 lg:-mt-8">
      <ProfileBanner />
      <div className="mx-auto grid max-w-6xl gap-x-10 gap-y-8 px-4 sm:px-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:px-8">
        <div className="min-w-0 space-y-6">
          <div className="space-y-4 [overflow-wrap:anywhere]">
            <Avatar
              person={user}
              size="xl"
              className="relative -mt-20 border-4 border-background"
            />
            <PageHeading title={user.name} />
          </div>
          <Button asChild variant="secondary" className="w-full">
            <Link
              to={managing ? '/profile' : '/profile?view=account'}
              onClick={() => notice.showSuccess('')}
            >
              {managing ? 'Back to profile' : 'Manage your account'}
            </Link>
          </Button>
          {/* On one column the settings would otherwise open out of sight, below this card. */}
          <div className={cn(managing && 'hidden lg:block')}>
            <ProfileAbout user={user} />
          </div>
        </div>
        <div className="min-w-0 space-y-4 lg:pt-8">
          <Notices notice={notice} />
          {managing ? (
            <AccountSettings user={user} notice={notice} />
          ) : (
            <ProfileOverview user={user} />
          )}
        </div>
      </div>
    </div>
  );
}
