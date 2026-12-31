import type { WorkLocation } from '@app/shared';
import { Plus } from 'lucide-react';
import { deleteWorkLocation, listWorkLocations } from '@/api/workLocations';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { useResource } from '@/hooks/useResource';
import { WorkLocationDialog } from './workLocations/WorkLocationDialog';
import { WorkLocationTable } from './workLocations/WorkLocationTable';

type Open =
  | { kind: 'edit'; location: WorkLocation | null }
  | { kind: 'delete'; location: WorkLocation; isLast: boolean };

export function WorkLocationsPage() {
  const locations = useResource(listWorkLocations, 'work-locations');
  const dialogs = useDialogs<Open>(locations.reload);
  const { dialog } = dialogs;

  return (
    <>
      <PageHeading title="Work locations">
        <Button onClick={() => dialogs.open({ kind: 'edit', location: null })}>
          <Plus aria-hidden="true" />
          Add work location
        </Button>
      </PageHeading>
      <div className="space-y-1 text-sm text-muted-foreground">
        <p>
          People can time in and time out only inside one of these areas. Without any work location,
          they can do so from anywhere.
        </p>
        <p>
          Phones and other computers can share their location only when this site is opened over
          HTTPS.
        </p>
      </div>
      <Notices notice={dialogs.notice} />
      <ResourceView resource={locations}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState message="No work locations yet. People can time in and time out from anywhere." />
          ) : (
            <WorkLocationTable
              locations={list}
              onEdit={(location) => dialogs.open({ kind: 'edit', location })}
              onDelete={(location) =>
                dialogs.open({ kind: 'delete', location, isLast: list.length === 1 })
              }
            />
          )
        }
      </ResourceView>
      {dialog?.kind === 'edit' && (
        <WorkLocationDialog
          location={dialog.location}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete work location?"
          description={`${dialog.location.name} will be removed.${
            dialog.isLast ? ' People will then be able to time in and time out from anywhere.' : ''
          }`}
          confirmLabel="Delete"
          onClose={dialogs.close}
          onNotFound={dialogs.notFound}
          onConfirm={async () => {
            await deleteWorkLocation(dialog.location.id);
            await dialogs.done('Work location deleted.');
          }}
        />
      )}
    </>
  );
}
