import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, ok } from './helpers/api';
import { attendanceToday, currentUser, dashboard, entry } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const card = () => screen.findByRole('region', { name: 'Time in and out' });

describe('dashboard', () => {
  it('shows loading, then an error with a retry', async () => {
    let fails = true;
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /dashboard': () => (fails ? failure('INTERNAL_ERROR') : ok(dashboard())),
    });
    const user = renderApp('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('An unexpected error occurred');
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await card();
  });

  it('shows the empty regions and hides approvals and headcount for employees', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /dashboard': ok(dashboard()),
    });
    renderApp('/');
    const out = await screen.findByRole('region', { name: 'Out today' });
    expect(within(out).getByText('Nobody is out today.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Leave balances' })).toHaveTextContent('Vacation');
    expect(screen.queryByRole('region', { name: 'Pending approvals' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Headcount' })).not.toBeInTheDocument();
  });

  it('shows approvals and headcount when the server sends them', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /dashboard': ok(
        dashboard({
          pendingApprovals: 4,
          headcount: { active: 8, onLeaveToday: 1, timedInNow: 5 },
        }),
      ),
    });
    renderApp('/');
    const approvals = await screen.findByRole('region', { name: 'Pending approvals' });
    expect(approvals).toHaveTextContent('4');
    expect(within(approvals).getByRole('link', { name: 'Review requests' })).toHaveAttribute(
      'href',
      '/leave?tab=approvals',
    );
    expect(screen.getByRole('region', { name: 'Headcount' })).toHaveTextContent('Timed in now');
  });
});

describe('time card', () => {
  it('times in, then offers time out, using the company zone', async () => {
    const open = entry();
    let working = false;
    const state = () =>
      working
        ? attendanceToday({ state: 'working', openEntry: open, entries: [open] })
        : attendanceToday();
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /dashboard': () => ok(dashboard({ attendance: state() })),
      'POST /attendance/time-in': () => {
        working = true;
        return ok(state());
      },
    });
    const user = renderApp('/');
    const region = await card();
    expect(region).toHaveTextContent('Not timed in');
    expect(region).toHaveTextContent('10:00 company time');
    await user.click(within(region).getByRole('button', { name: 'Time in' }));
    expect(await within(region).findByRole('button', { name: 'Time out' })).toBeEnabled();
    expect(region).toHaveTextContent('Since 09:00');
    expect(within(region).getByText('Timed in.')).toBeInTheDocument();
    expect(api.sent('POST /attendance/time-in')[0].body).toEqual({});
  });

  it('shows a finished day and the stale entry notice', async () => {
    const closed = entry({ timeOut: '2026-12-29T08:30:00.000Z', workedMinutes: 450 });
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /dashboard': ok(
        dashboard({
          attendance: attendanceToday({
            state: 'finished',
            entries: [closed],
            workedMinutes: 450,
            staleCount: 1,
          }),
        }),
      ),
    });
    renderApp('/');
    const region = await card();
    expect(region).toHaveTextContent('Finished for today');
    expect(region).toHaveTextContent('7 h 30 min');
    expect(region).toHaveTextContent('Timed out at 16:30');
    expect(region).toHaveTextContent('Ask HR to correct it.');
    expect(within(region).getByRole('button', { name: 'Time in' })).toBeInTheDocument();
  });

  it('reloads and explains a conflict', async () => {
    let calls = 0;
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /dashboard': () => {
        calls += 1;
        const open = entry();
        return ok(
          dashboard(
            calls > 1
              ? { attendance: attendanceToday({ state: 'working', openEntry: open }) }
              : {},
          ),
        );
      },
      'POST /attendance/time-in': failure('ALREADY_TIMED_IN'),
    });
    const user = renderApp('/');
    const region = await card();
    await user.click(within(region).getByRole('button', { name: 'Time in' }));
    expect(await within(region).findByRole('alert')).toHaveTextContent('You are already timed in');
    expect(await within(region).findByRole('button', { name: 'Time out' })).toBeInTheDocument();
  });
});
