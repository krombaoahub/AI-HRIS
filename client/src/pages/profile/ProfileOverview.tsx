import type { Employee, FullEmployee, LeaveRequest } from '@app/shared';
import { CalendarCheck } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { listEmployees } from '@/api/employees';
import { getLeaveBalances, listLeaveRequests } from '@/api/leave';
import { Avatar } from '@/components/Avatar';
import { BalanceList } from '@/components/BalanceList';
import { EmptyState } from '@/components/EmptyState';
import { ResourceView } from '@/components/ResourceView';
import { Card } from '@/components/ui/card';
import { useResource } from '@/hooks/useResource';
import { LEAVE_STATUS_LABELS, LEAVE_TYPE_LABELS } from '@/labels';
import { formatDateRange, formatDays } from '@/lib/format';

const MAX_REQUESTS = 5;
const MAX_COLLEAGUES = 8;

function Block({
  title,
  description,
  link,
  children,
}: {
  title: string;
  description?: string;
  link?: { to: string; label: string };
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {link && (
          <Link
            to={link.to}
            aria-label={link.label}
            className="shrink-0 rounded-sm text-sm font-medium leading-7 text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            View all
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

function latest(requests: LeaveRequest[]): LeaveRequest[] {
  return [...requests]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_REQUESTS);
}

/** Manager first, then direct reports and people in the same department. */
function colleagues(user: FullEmployee, employees: Employee[]): Employee[] {
  const others = employees.filter(({ id }) => id !== user.id);
  const isManager = ({ id }: Employee) => id === user.managerId;
  const isTeammate = ({ managerId, departmentId }: Employee) =>
    managerId === user.id || (departmentId !== null && departmentId === user.departmentId);
  return [
    ...others.filter(isManager),
    ...others.filter((person) => !isManager(person) && isTeammate(person)),
  ].slice(0, MAX_COLLEAGUES);
}

function RequestList({ requests }: { requests: LeaveRequest[] }) {
  if (requests.length === 0) return <EmptyState message="You have no leave requests yet." />;
  return (
    <Card className="p-5">
      <ul className="space-y-4">
        {latest(requests).map((request) => (
          <li key={request.id} className="flex items-center gap-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <CalendarCheck aria-hidden="true" className="h-4 w-4" />
            </span>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {LEAVE_TYPE_LABELS[request.type]}, {formatDays(request.days)}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatDateRange(request.startDate, request.endDate)} ·{' '}
                {LEAVE_STATUS_LABELS[request.status]}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ColleagueList({ user, employees }: { user: FullEmployee; employees: Employee[] }) {
  const people = colleagues(user, employees);
  if (people.length === 0) return <EmptyState message="Nobody is in your team yet." />;
  return (
    <ul className="flex flex-wrap gap-2">
      {people.map((person) => (
        <li
          key={person.id}
          className="flex min-w-0 items-center gap-2 rounded-full bg-primary/10 py-1 pl-1 pr-4 text-sm"
        >
          <Avatar person={person} />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="block font-medium leading-tight">{person.name}</span>
            <span className="block text-xs">
              {person.id === user.managerId ? 'Your manager' : person.position}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Three independent requests, so that one failure leaves the other blocks usable. */
export function ProfileOverview({ user }: { user: FullEmployee }) {
  const requests = useResource(() => listLeaveRequests({ scope: 'mine' }), user.id);
  const balances = useResource(() => getLeaveBalances(), user.id);
  const employees = useResource(() => listEmployees(), user.id);
  return (
    <div className="space-y-10">
      <Block
        title="Recent leave"
        description="Your latest leave requests."
        link={{ to: '/leave', label: 'View all leave requests' }}
      >
        <ResourceView resource={requests}>{(data) => <RequestList requests={data} />}</ResourceView>
      </Block>
      <Block title="Leave balances">
        <ResourceView resource={balances}>
          {(summary) => (
            <div className="rounded-lg bg-muted p-2.5">
              <BalanceList summary={summary} />
            </div>
          )}
        </ResourceView>
      </Block>
      <Block title="Works with" link={{ to: '/employees', label: 'View all employees' }}>
        <ResourceView resource={employees}>
          {(data) => <ColleagueList user={user} employees={data} />}
        </ResourceView>
      </Block>
    </div>
  );
}
