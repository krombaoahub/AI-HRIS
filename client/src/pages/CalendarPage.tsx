import {
  calendarScopesFor,
  defaultCalendarScope,
  ScopeSchema,
  type CalendarItem,
} from '@app/shared';
import { useState } from 'react';
import { getCalendar } from '@/api/calendar';
import { useCurrentUser } from '@/auth/useAuth';
import { PageHeading } from '@/components/PageHeading';
import { ResourceView } from '@/components/ResourceView';
import { useResource } from '@/hooks/useResource';
import { gridRange } from '@/lib/month';
import { CalendarToolbar, type Layout } from './calendar/CalendarToolbar';
import { EventList } from './calendar/EventList';
import { ItemDetails } from './calendar/ItemDetails';
import { Legend } from './calendar/Legend';
import { MonthGrid } from './calendar/MonthGrid';

function initialLayout(): Layout {
  return window.matchMedia?.('(max-width: 767px)').matches ? 'list' : 'month';
}

export function CalendarPage() {
  const { user, today } = useCurrentUser();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [scope, setScope] = useState(() => defaultCalendarScope(user.role));
  const [layout, setLayout] = useState(initialLayout);
  const [selected, setSelected] = useState<CalendarItem | null>(null);
  const { from, to } = gridRange(month);
  const calendar = useResource(() => getCalendar(from, to, scope), `${scope}:${from}:${to}`);

  return (
    <>
      <PageHeading title="Calendar" />
      <CalendarToolbar
        month={month}
        scope={scope}
        scopes={calendarScopesFor(user.role)}
        layout={layout}
        onMonth={setMonth}
        onToday={() => setMonth(today.slice(0, 7))}
        onScope={(value) => setScope(ScopeSchema.parse(value))}
        onLayout={setLayout}
      />
      <Legend />
      <ResourceView resource={calendar}>
        {(data) =>
          layout === 'month' ? (
            <MonthGrid
              month={month}
              today={today}
              items={data.items}
              onSelect={setSelected}
              onMore={(date) => {
                setMonth(date.slice(0, 7));
                setLayout('list');
              }}
            />
          ) : (
            <EventList month={month} items={data.items} onSelect={setSelected} />
          )
        }
      </ResourceView>
      {selected && <ItemDetails item={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
