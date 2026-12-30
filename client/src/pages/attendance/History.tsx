import {
  AttendanceListQuerySchema,
  can,
  recordScopesFor,
  ScopeSchema,
  type AttendanceEntry,
  type Scope,
} from '@app/shared';
import { useEffect, useRef, useState } from 'react';
import { listAttendance } from '@/api/attendance';
import { useCurrentUser } from '@/auth/useAuth';
import { EmptyState } from '@/components/EmptyState';
import { Notices } from '@/components/Notices';
import { ResourceView } from '@/components/ResourceView';
import { Button } from '@/components/ui/button';
import { useDialogs } from '@/hooks/useDialogs';
import { fieldErrorsOf } from '@/hooks/useForm';
import { useResource } from '@/hooks/useResource';
import { formatDate } from '@/lib/format';
import { EntryDialog } from './EntryDialog';
import { HistoryFilters } from './HistoryFilters';
import { HistoryTable } from './HistoryTable';

/** `version` changes when the viewer times in or out, which reloads the list. */
export function History({ version }: { version: string | undefined }) {
  const { user, today, companyTimeZone } = useCurrentUser();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const [scope, setScope] = useState<Scope>('mine');
  const query = AttendanceListQuerySchema.safeParse({ scope, from, to });
  const resource = useResource(
    () => (query.success ? listAttendance(scope, from, to) : Promise.resolve([])),
    `${scope}:${from}:${to}`,
  );
  const seenVersion = useRef(version);
  const { reload } = resource;
  useEffect(() => {
    const previous = seenVersion.current;
    seenVersion.current = version;
    if (previous !== undefined && previous !== version) void reload();
  }, [version, reload]);
  const dialogs = useDialogs<{ entry: AttendanceEntry | null }>(resource.reload);
  const canCorrect = can(user.role, 'attendance.correct');

  const correct = (entry: AttendanceEntry) =>
    entry.employeeId !== user.id && (
      <Button
        variant="outline"
        size="sm"
        aria-label={`Correct ${entry.employeeName}, ${formatDate(entry.workDate)}`}
        onClick={() => dialogs.open({ entry })}
      >
        Correct
      </Button>
    );

  return (
    <>
      <Notices notice={dialogs.notice} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <HistoryFilters
          from={from}
          to={to}
          scope={scope}
          scopes={recordScopesFor(user.role)}
          errors={query.success ? {} : fieldErrorsOf(query.error)}
          onFrom={setFrom}
          onTo={setTo}
          onScope={(value) => setScope(ScopeSchema.parse(value))}
        />
        {canCorrect && <Button onClick={() => dialogs.open({ entry: null })}>Add entry</Button>}
      </div>
      {query.success && (
        <ResourceView resource={resource}>
          {(entries) =>
            entries.length === 0 ? (
              <EmptyState message="No attendance records in this period." />
            ) : (
              <HistoryTable
                entries={entries}
                timeZone={companyTimeZone}
                showEmployee={scope !== 'mine'}
                action={canCorrect ? correct : undefined}
              />
            )
          }
        </ResourceView>
      )}
      {dialogs.dialog && (
        <EntryDialog
          entry={dialogs.dialog.entry}
          close={dialogs.close}
          done={dialogs.done}
          notFound={dialogs.notFound}
        />
      )}
    </>
  );
}
