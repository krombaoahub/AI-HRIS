import { can } from '@app/shared';
import { useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '@/auth/useAuth';
import { PageHeading } from '@/components/PageHeading';
import { Tabs } from '@/components/Tabs';
import { AllRequests } from './leave/AllRequests';
import { Approvals } from './leave/Approvals';
import { MyRequests } from './leave/MyRequests';

export function LeavePage() {
  const { user } = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const tabs = [{ id: 'mine', label: 'My requests' }];
  if (can(user.role, 'leave.decideTeam')) tabs.push({ id: 'approvals', label: 'Approvals' });
  if (can(user.role, 'leave.decideAll')) tabs.push({ id: 'all', label: 'All requests' });
  const requested = params.get('tab');
  const selected = tabs.find((tab) => tab.id === requested)?.id ?? 'mine';

  return (
    <>
      <PageHeading title="Leave" />
      <Tabs
        tabs={tabs}
        selected={selected}
        onSelect={(id) => setParams(id === 'mine' ? {} : { tab: id }, { replace: true })}
      >
        {selected === 'mine' && <MyRequests />}
        {selected === 'approvals' && <Approvals />}
        {selected === 'all' && <AllRequests />}
      </Tabs>
    </>
  );
}
