import { getSettings } from '@/api/settings';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { Section } from '@/components/Section';
import { useNotice } from '@/hooks/useNotice';
import { useResource } from '@/hooks/useResource';
import { TimeZoneForm } from './settings/TimeZoneForm';

export function SettingsPage() {
  const settings = useResource(getSettings, 'settings');
  const notice = useNotice();

  return (
    <>
      <PageHeading title="Settings" />
      <Notices notice={notice} />
      <ResourceView resource={settings}>
        {(data) => (
          <div className="max-w-xl">
            <Section title="Company time zone">
              <TimeZoneForm initial={data} notice={notice} />
            </Section>
          </div>
        )}
      </ResourceView>
    </>
  );
}
