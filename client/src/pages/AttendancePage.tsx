import { getAttendanceToday } from '@/api/attendance';
import { useCurrentUser } from '@/auth/useAuth';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { TimeCard } from '@/components/TimeCard';
import { useResource } from '@/hooks/useResource';
import { History } from './attendance/History';

export function AttendancePage() {
  const { companyTimeZone } = useCurrentUser();
  const today = useResource(getAttendanceToday, 'today');
  const version = today.data?.entries.map((entry) => `${entry.id}${entry.timeOut ?? ''}`).join();

  return (
    <>
      <PageHeading title="Attendance" />
      <ResourceView resource={today}>
        {(data) => (
          <TimeCard attendance={data} timeZone={companyTimeZone} onChanged={today.reload} />
        )}
      </ResourceView>
      <History version={version} />
    </>
  );
}
