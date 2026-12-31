import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, ok, type Reply } from './helpers/api';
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

function setup(role: 'employee' | 'hr', entries = HISTORY, patched: Reply = ok(HISTORY[0])) {
  const api = mockApi({
    'GET /auth/me': ok(currentUser(role)),
    'GET /attendance/today': ok(attendanceToday()),
    'GET /attendance': ok(entries),
    'GET /employees': ok([employee('employee'), employee('hr')]),
    [`PATCH /attendance/${HISTORY[0].id}`]: patched,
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

  describe('a missing time out', () => {
    // 20:50 on December 28 in Manila.
    const open = entry({ workDate: '2026-12-28', timeIn: '2026-12-28T12:50:00.000Z', isStale: true });

    async function correct(patched?: Reply) {
      const { api, user } = setup('hr', [open], patched);
      await user.click(await screen.findByRole('button', { name: /^Correct Elena Garcia/ }));
      const dialog = screen.getByRole('dialog', { name: 'Correct entry' });
      const field = (label: string) => within(dialog).getByLabelText(label);
      const fill = (label: string, value: string) =>
        fireEvent.change(field(label), { target: { value } });
      fill('Reason', 'Forgot');
      const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));
      return { field, fill, save, sent: () => api.sent(`PATCH /attendance/${open.id}`) };
    }

    it('fills in the next day for a night shift, and the same day otherwise', async () => {
      const { field, fill, save, sent } = await correct();
      fill('Time out', '23:10');
      expect(field('Date out')).toHaveValue('2026-12-28');
      fill('Time out', '06:40');
      expect(field('Date out')).toHaveValue('2026-12-29');
      await save();
      expect(sent()[0].body).toEqual({ timeOut: '2026-12-28T22:40:00.000Z', reason: 'Forgot' });
    });

    it('keeps a chosen date and says which rule it breaks', async () => {
      const { field, fill, save, sent } = await correct();
      fill('Date out', '2026-12-30');
      fill('Time out', '06:40');
      expect(field('Date out')).toHaveValue('2026-12-30');
      await save();
      expect(field('Date out')).toHaveAccessibleDescription(
        'Time out is more than 24 hours after time in. Check the date',
      );
      fill('Date out', '2026-12-28');
      await save();
      expect(field('Time out')).toHaveAccessibleDescription(
        'Time out must be after time in. For a night shift, choose the next day',
      );
      fill('Date out', '2026-12-27');
      await save();
      expect(field('Date out')).toHaveAccessibleDescription('Date out is before date in');
      expect(sent()).toHaveLength(0);
    });

    it('shows at the date that the server finds it in the future', async () => {
      const { field, fill, save, sent } = await correct(failure('ATTENDANCE_TIME_INVALID'));
      fill('Time out', '06:40');
      await save();
      expect(field('Date out')).toHaveAccessibleDescription(
        'This is in the future. Check the date and the time',
      );
      expect(sent()).toHaveLength(1);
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
