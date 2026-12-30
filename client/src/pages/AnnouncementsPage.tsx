import { can, type Announcement, type Department } from '@app/shared';
import { Plus } from 'lucide-react';
import { deleteAnnouncement, listAnnouncements } from '@/api/announcements';
import { listDepartments } from '@/api/departments';
import { useCurrentUser } from '@/auth/useAuth';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { AnnouncementCard } from './announcements/AnnouncementCard';
import { AnnouncementDialog } from './announcements/AnnouncementDialog';

type Open =
  | { kind: 'edit'; announcement: Announcement | null; departments: Department[] }
  | { kind: 'delete'; announcement: Announcement };

export function AnnouncementsPage() {
  const { user } = useCurrentUser();
  const resource = useResource(
    () => Promise.all([listAnnouncements(), listDepartments()]),
    'announcements',
  );
  const dialogs = useDialogs<Open>(resource.reload);
  const { dialog } = dialogs;
  const departments = resource.data?.[1];
  const canAdd =
    can(user.role, 'announcements.manageAll') ||
    (can(user.role, 'announcements.manageDepartment') && user.departmentId !== null);

  return (
    <>
      <PageHeading title="Announcements">
        {canAdd && departments && (
          <Button onClick={() => dialogs.open({ kind: 'edit', announcement: null, departments })}>
            <Plus aria-hidden="true" />
            Add announcement
          </Button>
        )}
      </PageHeading>
      <Notices notice={dialogs.notice} />
      <ResourceView resource={resource}>
        {([announcements, names]) =>
          announcements.length === 0 ? (
            <EmptyState message="No announcements." />
          ) : (
            <ul className="space-y-3">
              {announcements.map((announcement) => (
                <AnnouncementCard
                  key={announcement.id}
                  announcement={announcement}
                  departments={names}
                  onEdit={() =>
                    dialogs.open({ kind: 'edit', announcement, departments: names })
                  }
                  onDelete={() => dialogs.open({ kind: 'delete', announcement })}
                />
              ))}
            </ul>
          )
        }
      </ResourceView>
      {dialog?.kind === 'edit' && (
        <AnnouncementDialog
          announcement={dialog.announcement}
          departments={dialog.departments}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete announcement?"
          description={`${dialog.announcement.title} will be removed.`}
          confirmLabel="Delete"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await deleteAnnouncement(dialog.announcement.id);
            await dialogs.done('Announcement deleted.');
          }}
        />
      )}
    </>
  );
}
