import { AUDIT_PAGE_SIZE, AuditActionSchema, type AuditAction } from '@app/shared';
import { useState } from 'react';
import { getAuditLog } from '@/api/audit';
import { useCurrentUser } from '@/auth/useAuth';
import { EmptyState } from '@/components/EmptyState';
import { Field } from '@/components/Field';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { TableScroll } from '@/components/TableScroll';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useResource } from '@/hooks/useResource';
import { AUDIT_ACTION_LABELS } from '@/labels';
import { formatDateTime } from '@/lib/format';

export function AuditLogPage() {
  const { companyTimeZone } = useCurrentUser();
  const [filter, setFilter] = useState<{ action?: AuditAction; page: number }>({ page: 1 });
  const log = useResource(
    () => getAuditLog(filter.page, filter.action),
    `${filter.action ?? ''}:${filter.page}`,
  );

  return (
    <>
      <PageHeading title="Audit log" />
      <div className="max-w-xs">
        <Field label="Action">
          {(props) => (
            <NativeSelect
              {...props}
              value={filter.action ?? ''}
              onChange={(e) => {
                const parsed = AuditActionSchema.safeParse(e.target.value);
                setFilter({ action: parsed.success ? parsed.data : undefined, page: 1 });
              }}
            >
              <option value="">All actions</option>
              {AuditActionSchema.options.map((action) => (
                <option key={action} value={action}>
                  {AUDIT_ACTION_LABELS[action]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      <ResourceView resource={log}>
        {({ data, total }) => {
          const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
          return (
            <>
              {data.length === 0 ? (
                <EmptyState message="No audit entries." />
              ) : (
                <TableScroll label="Audit entries">
                  <thead>
                    <tr>
                      <th scope="col">When</th>
                      <th scope="col">Who</th>
                      <th scope="col">Action</th>
                      <th scope="col">Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((entry) => (
                      <tr key={entry.id}>
                        <td className="whitespace-nowrap">
                          {formatDateTime(entry.at, companyTimeZone)}
                        </td>
                        <td>{entry.actorName}</td>
                        <td>{AUDIT_ACTION_LABELS[entry.action]}</td>
                        <td className="min-w-[16rem] [overflow-wrap:anywhere]">{entry.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableScroll>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="outline"
                  disabled={filter.page <= 1}
                  onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
                >
                  Previous page
                </Button>
                <span className="text-sm">
                  Page {filter.page} of {pages}
                </span>
                <Button
                  variant="outline"
                  disabled={filter.page >= pages}
                  onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
                >
                  Next page
                </Button>
              </div>
            </>
          );
        }}
      </ResourceView>
    </>
  );
}
