import type { Announcement, Audience, Department } from '@app/shared';
import { RowActions } from '@/components/RowActions';
import { Card } from '@/components/ui/card';
import { ROLE_LABELS } from '@/labels';
import { formatDateRange } from '@/lib/format';

function audienceText(audience: Audience, departments: Department[]): string {
  switch (audience.type) {
    case 'everyone':
      return 'Everyone';
    case 'departments':
      return audience.departmentIds
        .map((id) => departments.find((item) => item.id === id)?.name ?? 'Unknown department')
        .join(', ');
    case 'roles':
      return audience.roles.map((role) => ROLE_LABELS[role]).join(', ');
  }
}

export function AnnouncementCard({
  announcement,
  departments,
  onEdit,
  onDelete,
}: {
  announcement: Announcement;
  departments: Department[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { title, body, audience, startDate, endDate, authorName, canManage } = announcement;
  return (
    <li>
      <Card className="space-y-2 p-4 [overflow-wrap:anywhere]">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">
          {authorName}. For: {audienceText(audience, departments)}
          {startDate !== null && endDate !== null && `. ${formatDateRange(startDate, endDate)}`}
        </p>
        <p className="whitespace-pre-wrap text-sm">{body}</p>
        {canManage && <RowActions name={title} onEdit={onEdit} onDelete={onDelete} />}
      </Card>
    </li>
  );
}
