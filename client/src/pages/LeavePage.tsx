import { can } from '@app/shared';
import { useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '@/auth/useAuth';
import { PageHeading } from '@/components/PageHeading';
import { Tabs } from '@/components/Tabs';
import { Approvals } from './leave/Approvals';
import { MyRequests } from './leave/MyRequests';

export function LeavePage() {
  const { user } = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const tabs = [{ id: 'mine', label: 'My requests' }];
  if (can(user.role, 'leave.decideTeam')) tabs.push({ id: 'approvals', label: 'Approvals' });
  const selected = params.get('tab') === 'approvals' && tabs.length > 1 ? 'approvals' : 'mine';

  return (
    <>
      <PageHeading title="Leave" />
      <Tabs
        tabs={tabs}
        selected={selected}
        onSelect={(id) => setParams(id === 'approvals' ? { tab: id } : {}, { replace: true })}
      >
        {selected === 'approvals' ? <Approvals /> : <MyRequests />}
      </Tabs>
    </>
  );
}
