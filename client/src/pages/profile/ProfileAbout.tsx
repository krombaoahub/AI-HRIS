import type { FullEmployee } from '@app/shared';
import {
  AtSign,
  Briefcase,
  CalendarDays,
  CircleCheck,
  Mail,
  Network,
  Phone,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { useId } from 'react';
import { Card } from '@/components/ui/card';
import { EMPLOYEE_STATUS_LABELS, ROLE_LABELS } from '@/labels';
import { formatDate } from '@/lib/format';

type Item = [icon: LucideIcon, label: string, value: string];

function Group({ title, items }: { title: string; items: Item[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      <dl className="space-y-4">
        {items.map(([Icon, label, value]) => (
          <div key={label} className="relative pl-9 text-sm">
            <dt className="text-xs text-muted-foreground">
              <Icon aria-hidden="true" className="absolute left-0 top-2 h-5 w-5" />
              {label}
            </dt>
            <dd className="[overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProfileAbout({ user }: { user: FullEmployee }) {
  return (
    <Card className="space-y-8 p-5 sm:p-6">
      <Group
        title="About"
        items={[
          [Briefcase, 'Position', user.position],
          [Network, 'Department', user.departmentName ?? 'None'],
          [UserRound, 'Manager', user.managerName ?? 'None'],
          [ShieldCheck, 'Role', ROLE_LABELS[user.role]],
          [CircleCheck, 'Status', EMPLOYEE_STATUS_LABELS[user.status]],
          [CalendarDays, 'Hire date', formatDate(user.hireDate)],
        ]}
      />
      <Group
        title="Contact"
        items={[
          [Mail, 'Email', user.email],
          [AtSign, 'Username', user.username],
          [Phone, 'Phone', user.phone || 'None'],
        ]}
      />
    </Card>
  );
}
