import type { Dashboard } from '@app/shared';
import { Link } from 'react-router-dom';
import { getDashboard } from '@/api/dashboard';
import { useCurrentUser } from '@/auth/useAuth';
import { BalanceList } from '@/components/BalanceList';
import { EmptyState } from '@/components/EmptyState';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { Section } from '@/components/Section';
import { TimeCard } from '@/components/TimeCard';
import { useResource } from '@/hooks/useResource';
import { DAY_PART_LABELS } from '@/labels';
import { formatDate } from '@/lib/format';
import { DashboardAnnouncements } from './dashboard/DashboardAnnouncements';

function DashboardContent({
  data,
  timeZone,
  reload,
}: {
  data: Dashboard;
  timeZone: string;
  reload: () => Promise<void>;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="min-w-0 md:col-span-2">
        <TimeCard attendance={data.attendance} timeZone={timeZone} onChanged={reload} />
      </div>
      <div className="min-w-0 md:col-span-2">
        <Section title="Leave balances">
          <BalanceList summary={data.leaveBalances} />
          <p className="mt-3 text-sm text-muted-foreground">
            My pending requests: {data.myPendingRequests}
          </p>
        </Section>
      </div>
      {data.pendingApprovals !== null && (
        <Section title="Pending approvals">
          <p className="text-3xl font-bold">{data.pendingApprovals}</p>
          <Link to="/leave?tab=approvals" className="text-sm underline underline-offset-4">
            Review requests
          </Link>
        </Section>
      )}
      {data.headcount !== null && (
        <Section title="Headcount">
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-muted-foreground">Active</dt>
              <dd className="text-2xl font-bold">{data.headcount.active}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">On leave today</dt>
              <dd className="text-2xl font-bold">{data.headcount.onLeaveToday}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Timed in now</dt>
              <dd className="text-2xl font-bold">{data.headcount.timedInNow}</dd>
            </div>
          </dl>
        </Section>
      )}
      <Section title="Out today">
        {data.outToday.length === 0 ? (
          <EmptyState message="Nobody is out today." />
        ) : (
          <ul className="space-y-1 text-sm">
            {data.outToday.map((person, index) => (
              <li key={`${person.employeeId}-${index}`}>
                {person.employeeName} ({DAY_PART_LABELS[person.dayPart]})
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Upcoming holidays">
        {data.upcomingHolidays.length === 0 ? (
          <EmptyState message="No upcoming holidays." />
        ) : (
          <ul className="space-y-1 text-sm">
            {data.upcomingHolidays.map((holiday) => (
              <li key={holiday.id} className="flex flex-wrap justify-between gap-2">
                <span>{holiday.name}</span>
                <span className="text-muted-foreground">{formatDate(holiday.date)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <div className="min-w-0 md:col-span-2">
        <DashboardAnnouncements announcements={data.announcements} />
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { companyTimeZone } = useCurrentUser();
  const dashboard = useResource(getDashboard, 'dashboard');
  return (
    <>
      <PageHeading title="Dashboard" />
      <ResourceView resource={dashboard}>
        {(data) => (
          <DashboardContent data={data} timeZone={companyTimeZone} reload={dashboard.reload} />
        )}
      </ResourceView>
    </>
  );
}
