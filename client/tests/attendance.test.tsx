import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok } from './helpers/api';
import { attendanceToday, currentUser, employee, entry } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const HISTORY = [
  entry({
    workDate: '2026-12-28',
    timeIn: '2026-12-28T14:00:00.000Z',
    timeOut: '2026-12-28T22:00:00.000Z',
    workedMinutes: 480,
    correction: { byName: 'Hana Reyes', at: '2026-12-29T00:00:00.000Z', reason: 'Forgot' },
  }),
];

function setup(role: 'employee' | 'hr', entries = HISTORY) {
  const api = mockApi({
    'GET /auth/me': ok(currentUser(role)),
    'GET /attendance/today': ok(attendanceToday()),
    'GET /attendance': ok(entries),
    'GET /employees': ok([employee('employee'), employee('hr')]),
    [`PATCH /attendance/${HISTORY[0].id}`]: ok(HISTORY[0]),
  });
  const user = renderApp('/attendance');
  return { api, user };
}

describe('attendance', () => {
  it('shows company-zone times, overnight shifts and corrections', async () => {
    const { api } = setup('employee');
    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('22:00');
    expect(table).toHaveTextContent('06:00 (+1 day)');
    expect(table).toHaveTextContent('8 h 0 min');
    expect(table).toHaveTextContent('Corrected by Hana Reyes: Forgot');
    expect(screen.queryByRole('columnheader', { name: 'Employee' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('View')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add entry' })).not.toBeInTheDocument();
    expect(api.sent('GET /attendance')[0].query).toEqual({
      scope: 'mine',
      from: '2026-12-01',
      to: '2026-12-29',
    });
  });

  it('has an empty state', async () => {
    setup('employee', []);
    expect(
      await screen.findByText('No attendance records in this period.'),
    ).toBeInTheDocument();
  });

  it('corrects only the changed time, in the company zone', async () => {
    const { api, user } = setup('hr');
    await user.click(await screen.findByRole('button', { name: /^Correct Elena Garcia/ }));
    const dialog = screen.getByRole('dialog', { name: 'Correct entry' });
    const timeOut = within(dialog).getByLabelText('Time out');
    expect(timeOut).toHaveValue('06:00');
    await user.clear(timeOut);
    await user.type(timeOut, '07:30');
    await user.type(within(dialog).getByLabelText('Reason'), 'Stayed late');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Entry corrected.')).toBeInTheDocument();
    expect(api.sent(`PATCH /attendance/${HISTORY[0].id}`)[0].body).toEqual({
      timeOut: '2026-12-28T23:30:00.000Z',
      reason: 'Stayed late',
    });
  });

  it('validates a new entry before sending it', async () => {
    const { api, user } = setup('hr');
    await user.click(await screen.findByRole('button', { name: 'Add entry' }));
    const dialog = screen.getByRole('dialog', { name: 'Add entry' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByLabelText('Date in')).toHaveAccessibleDescription(
      'Date is required',
    );
    expect(within(dialog).getByLabelText('Reason')).toHaveAttribute('aria-invalid', 'true');
    expect(api.sent('POST /attendance')).toHaveLength(0);
  });
});
