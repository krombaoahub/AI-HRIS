import type { Role } from '@app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok } from './helpers/api';
import { currentUser, dashboard, ZONE } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const COMMON = ['Dashboard', 'Calendar', 'Leave', 'Attendance', 'Employees'];
const NAV: Record<Role, string[]> = {
  employee: [...COMMON, 'Announcements', 'Holidays'],
  manager: [...COMMON, 'Announcements', 'Holidays'],
  hr: [...COMMON, 'Departments', 'Announcements', 'Holidays', 'Work locations'],
  admin: [...COMMON, 'Departments', 'Announcements', 'Holidays', 'Work locations', 'Audit log', 'Settings'],
};

function signedIn(role: Role) {
  return mockApi({
    'GET /auth/me': ok(currentUser(role)),
    'GET /dashboard': ok(dashboard()),
    'GET /departments': ok([]),
    'GET /holidays': ok([]),
    'GET /work-locations': ok([]),
    'GET /audit-log': { status: 200, body: { data: [], total: 0 } },
    'GET /settings': ok({
      companyTimeZone: null,
      defaultTimeZone: ZONE,
      effectiveTimeZone: ZONE,
    }),
  });
}

describe.each(['employee', 'manager', 'hr', 'admin'] as const)('navigation for %s', (role) => {
  it('lists exactly the allowed pages', async () => {
    signedIn(role);
    renderApp('/');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual(NAV[role]);
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'My profile' })).toBeInTheDocument();
  });

  it.each([
    ['/departments', 'Departments', 'GET /departments'],
    ['/work-locations', 'Work locations', 'GET /work-locations'],
    ['/audit-log', 'Audit log', 'GET /audit-log'],
    ['/settings', 'Settings', 'GET /settings'],
  ])('guards %s', async (path, label, route) => {
    const api = signedIn(role);
    renderApp(path);
    const allowed = NAV[role].includes(label);
    await screen.findByRole('heading', { level: 1, name: allowed ? label : 'No access' });
    if (allowed) {
      await waitFor(() => expect(api.sent(route)).toHaveLength(1));
    } else {
      expect(screen.getByText('You do not have permission to view this page.')).toBeInTheDocument();
      expect(api.calls.map((call) => call.path)).toEqual(['/auth/me']);
    }
  });
});

describe('navigation', () => {
  it('shows a page for unknown paths', async () => {
    signedIn('employee');
    renderApp('/nothing-here');
    await screen.findByRole('heading', { level: 1, name: 'Page not found' });
  });

  it('closes the mobile menu after navigating and focuses the heading', async () => {
    signedIn('employee');
    const user = renderApp('/');
    await screen.findByRole('navigation', { name: 'Main' });
    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    await user.click(within(menu).getByRole('link', { name: 'Holidays' }));
    const heading = await screen.findByRole('heading', { level: 1, name: 'Holidays' });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.title).toBe('Holidays - HRIS');
  });
});
