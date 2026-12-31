import { can, type Permission, type Role } from '@app/shared';
import {
  Building2,
  CalendarDays,
  Clock,
  History,
  LayoutDashboard,
  MapPin,
  Megaphone,
  PartyPopper,
  Plane,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission;
}

const ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/leave', label: 'Leave', icon: Plane },
  { to: '/attendance', label: 'Attendance', icon: Clock },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/departments', label: 'Departments', icon: Building2, permission: 'departments.manage' },
  { to: '/announcements', label: 'Announcements', icon: Megaphone },
  { to: '/holidays', label: 'Holidays', icon: PartyPopper },
  {
    to: '/work-locations',
    label: 'Work locations',
    icon: MapPin,
    permission: 'locations.manage',
  },
  { to: '/audit-log', label: 'Audit log', icon: History, permission: 'audit.view' },
  { to: '/settings', label: 'Settings', icon: Settings, permission: 'settings.manage' },
];

export function navItemsFor(role: Role): NavItem[] {
  return ITEMS.filter((item) => item.permission === undefined || can(role, item.permission));
}
