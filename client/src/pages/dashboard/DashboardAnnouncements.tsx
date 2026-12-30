import type { Announcement } from '@app/shared';
import { EmptyState } from '@/components/EmptyState';
import { Section } from '@/components/Section';
import { formatDateRange } from '@/lib/format';

export function DashboardAnnouncements({ announcements }: { announcements: Announcement[] }) {
  return (
    <Section title="Announcements">
      {announcements.length === 0 ? (
        <EmptyState message="No announcements." />
      ) : (
        <ul className="space-y-3">
          {announcements.map((announcement) => (
            <li key={announcement.id} className="border-l-4 border-blue-700 pl-3">
              <h3 className="font-medium">{announcement.title}</h3>
              {announcement.startDate !== null && announcement.endDate !== null && (
                <p className="text-xs text-muted-foreground">
                  {formatDateRange(announcement.startDate, announcement.endDate)}
                </p>
              )}
              <p className="whitespace-pre-wrap text-sm">{announcement.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
