import { ERROR_MESSAGES } from '@app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { failure, mockApi, ok, type Reply } from './helpers/api';
import { balances, currentUser, leaveRequest, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

function mine(requests = [leaveRequest({ canCancel: true })]) {
  return mockApi({
    'GET /auth/me': ok(currentUser('employee')),
    'GET /leave-balances': ok(balances),
    'GET /leave-requests': ok(requests),
    'GET /holidays': ok([{ id: uuid(200), date: '2027-01-01', name: "New Year's Day" }]),
    'POST /leave-requests': ok(leaveRequest(), 201),
    [`POST /leave-requests/${uuid(100)}/cancel`]: ok(leaveRequest({ status: 'cancelled' })),
  });
}

describe('my leave', () => {
  it('has no approvals tab for employees and shows the empty state', async () => {
    mine([]);
    renderApp('/leave?tab=approvals');
    expect(
      await screen.findByText('You have no leave requests for this year.'),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['My requests']);
  });

  it('offers cancelling only when the server allows it', async () => {
    mine([leaveRequest({ canCancel: false, status: 'approved' })]);
    renderApp('/leave');
    expect(await screen.findByText('Family trip')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Cancel request/ })).not.toBeInTheDocument();
  });

  it('cancels after confirmation', async () => {
    const api = mine();
    const user = renderApp('/leave');
    await user.click(await screen.findByRole('button', { name: /^Cancel request/ }));
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel this request?' });
    expect(within(dialog).getByRole('button', { name: 'Keep request' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByText('Leave request cancelled.')).toBeInTheDocument();
    expect(api.sent(`POST /leave-requests/${uuid(100)}/cancel`)).toHaveLength(1);
  });

  it('shows field errors and sends nothing', async () => {
    const api = mine();
    const user = renderApp('/leave');
    await user.click(await screen.findByRole('button', { name: 'Request leave' }));
    const dialog = screen.getByRole('dialog', { name: 'Request leave' });
    await user.click(within(dialog).getByRole('button', { name: 'Submit request' }));
    expect(within(dialog).getByLabelText('Reason')).toHaveAccessibleDescription(
      'Reason is required',
    );
    expect(within(dialog).getByLabelText('Start date')).toHaveAttribute('aria-invalid', 'true');

    await user.type(within(dialog).getByLabelText('Start date'), '2027-01-06');
    await user.type(within(dialog).getByLabelText('End date'), '2027-01-04');
    await user.type(within(dialog).getByLabelText('Reason'), 'Trip');
    await user.click(within(dialog).getByRole('button', { name: 'Submit request' }));
    expect(within(dialog).getByText('End date must not be before start date')).toBeInTheDocument();
    expect(api.sent('POST /leave-requests')).toHaveLength(0);
  });

  it('estimates working days without the holiday and files the request', async () => {
    const api = mine();
    const user = renderApp('/leave');
    await user.click(await screen.findByRole('button', { name: 'Request leave' }));
    const dialog = screen.getByRole('dialog', { name: 'Request leave' });
    await user.type(within(dialog).getByLabelText('Start date'), '2027-01-01');
    await user.type(within(dialog).getByLabelText('End date'), '2027-01-06');
    expect(await within(dialog).findByText('3 working days')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Reason'), 'Family trip');
    await user.click(within(dialog).getByRole('button', { name: 'Submit request' }));
    expect(await screen.findByText('Leave request sent.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.sent('POST /leave-requests')[0].body).toEqual({
      type: 'vacation',
      startDate: '2027-01-01',
      endDate: '2027-01-06',
      dayPart: 'full',
      reason: 'Family trip',
    });
  });

  it('opens a dialog without warnings, locks it while pending and keeps a failure inside', async () => {
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    let release: () => void = () => undefined;
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /leave-balances': ok(balances),
      'GET /leave-requests': ok([]),
      'GET /holidays': ok([]),
      'POST /leave-requests': () =>
        new Promise((resolve) => {
          release = () => resolve(failure('LEAVE_OVERLAP'));
        }),
    });
    const user = renderApp('/leave');
    const opener = await screen.findByRole('button', { name: 'Request leave' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Request leave' });
    expect(dialog).toHaveAccessibleDescription('Your request is sent for approval.');
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Start date'), '2027-01-04');
    await user.type(within(dialog).getByLabelText('End date'), '2027-01-04');
    await user.type(within(dialog).getByLabelText('Reason'), 'Trip');
    await user.click(within(dialog).getByRole('button', { name: 'Submit request' }));
    expect(within(dialog).getByRole('button', { name: 'Submit request' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();

    release();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'These dates overlap another pending or approved request',
    );
    expect(within(dialog).getByLabelText('Reason')).toHaveValue('Trip');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
  });
});

function approvals() {
  let pending = [
    leaveRequest({ canDecide: true }),
    leaveRequest({ id: uuid(101), employeeId: uuid(6), employeeName: 'Priya Shah' }),
  ];
  const decide = () => {
    pending = [];
    return ok(leaveRequest({ status: 'approved' }));
  };
  return mockApi({
    'GET /auth/me': ok(currentUser('manager')),
    'GET /leave-requests': () => ok(pending),
    [`POST /leave-requests/${uuid(100)}/decision`]: decide,
  });
}

describe('approvals', () => {
  it('lists only decidable requests, in the widest scope', async () => {
    const api = approvals();
    renderApp('/leave?tab=approvals');
    expect(await screen.findByRole('button', { name: 'Approve Ben Tan' })).toBeInTheDocument();
    expect(screen.queryByText(/Priya Shah/)).not.toBeInTheDocument();
    expect(api.sent('GET /leave-requests')[0].query).toEqual({ scope: 'team', status: 'pending' });
    expect(screen.getByRole('tab', { name: 'Approvals' })).toHaveAttribute('aria-selected', 'true');
  });

  it('approves with an empty note and focuses the heading when the row is gone', async () => {
    const api = approvals();
    const user = renderApp('/leave?tab=approvals');
    await user.click(await screen.findByRole('button', { name: 'Approve Ben Tan' }));
    const dialog = screen.getByRole('dialog', { name: 'Approve request' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Request approved.')).toBeInTheDocument();
    expect(screen.getByText('No requests waiting for you.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    expect(api.sent(`POST /leave-requests/${uuid(100)}/decision`)[0].body).toEqual({
      decision: 'approve',
      note: '',
    });
  });

  it('requires a note to reject', async () => {
    const api = approvals();
    const user = renderApp('/leave?tab=approvals');
    await user.click(await screen.findByRole('button', { name: 'Reject Ben Tan' }));
    const dialog = screen.getByRole('dialog', { name: 'Reject request' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(within(dialog).getByText('A note is required when rejecting')).toBeInTheDocument();
    expect(api.sent(`POST /leave-requests/${uuid(100)}/decision`)).toHaveLength(0);
    await user.type(within(dialog).getByLabelText('Note'), 'Release week');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await screen.findByText('Request rejected.')).toBeInTheDocument();
    expect(api.sent(`POST /leave-requests/${uuid(100)}/decision`)[0].body).toEqual({
      decision: 'reject',
      note: 'Release week',
    });
  });

  it('moves between tabs with the arrow keys', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('manager')),
      'GET /leave-requests': ok([]),
      'GET /leave-balances': ok(balances),
    });
    const user = renderApp('/leave');
    await user.click(await screen.findByRole('tab', { name: 'My requests' }));
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Approvals' })).toHaveFocus();
    expect(await screen.findByText('No requests waiting for you.')).toBeInTheDocument();
  });
});

function everyone(cancel: Reply = ok(leaveRequest({ status: 'cancelled' }))) {
  let requests = [
    leaveRequest({ canCancel: true }),
    leaveRequest({
      id: uuid(101),
      employeeId: uuid(6),
      employeeName: 'Priya Shah',
      status: 'rejected',
    }),
    leaveRequest({
      id: uuid(102),
      employeeId: uuid(2),
      employeeName: 'Hana Reyes',
      canCancel: true,
    }),
  ];
  return mockApi({
    'GET /auth/me': ok(currentUser('hr')),
    'GET /leave-requests': () => ok(requests),
    [`POST /leave-requests/${uuid(100)}/cancel`]: () => {
      // Either the cancellation worked or somebody else got there first.
      requests = requests.map((request) =>
        request.id === uuid(100)
          ? leaveRequest({ status: 'cancelled', canCancel: false })
          : request,
      );
      return cancel;
    },
  });
}

const CANCEL_BEN = 'Cancel request of Ben Tan, Vacation, Jan 4, 2027';

describe('all requests', () => {
  it.each(['hr', 'admin'] as const)('has the tab for %s', async (role) => {
    mockApi({ 'GET /auth/me': ok(currentUser(role)), 'GET /leave-requests': ok([]) });
    renderApp('/leave?tab=all');
    expect(await screen.findByText('No leave requests match.')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'All requests' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it.each(['manager', 'employee'] as const)(
    'falls back to My requests for %s without asking for the company',
    async (role) => {
      const api = mockApi({
        'GET /auth/me': ok(currentUser(role)),
        'GET /leave-balances': ok(balances),
        'GET /leave-requests': ok([]),
      });
      renderApp('/leave?tab=all');
      expect(
        await screen.findByText('You have no leave requests for this year.'),
      ).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'All requests' })).not.toBeInTheDocument();
      expect(api.sent('GET /leave-requests').map((call) => call.query.scope)).toEqual(['mine']);
    },
  );

  it('requests what the filters say', async () => {
    const api = everyone();
    const user = renderApp('/leave?tab=all');
    await screen.findByRole('button', { name: CANCEL_BEN });
    const last = () => api.sent('GET /leave-requests').slice(-1)[0].query;
    expect(last()).toEqual({ scope: 'company', year: '2026' });
    await user.selectOptions(screen.getByLabelText('Status'), 'Approved');
    await user.selectOptions(screen.getByLabelText('Year'), '2027');
    await waitFor(() =>
      expect(last()).toEqual({ scope: 'company', year: '2027', status: 'approved' }),
    );
    await user.selectOptions(screen.getByLabelText('Status'), 'All');
    await waitFor(() => expect(last()).toEqual({ scope: 'company', year: '2027' }));
  });

  it('leaves out own requests and offers cancelling only where allowed', async () => {
    everyone();
    renderApp('/leave?tab=all');
    await screen.findByRole('button', { name: CANCEL_BEN });
    expect(screen.getByText('Priya Shah, Engineering')).toBeInTheDocument();
    expect(screen.queryByText(/Hana Reyes, Engineering/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Cancel request/ })).toHaveLength(1);
  });

  it('names the two half days of one date differently', async () => {
    const half = { startDate: '2027-01-04', endDate: '2027-01-04', days: 0.5, canCancel: true };
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /leave-requests': ok([
        leaveRequest({ ...half, dayPart: 'am' }),
        leaveRequest({ ...half, id: uuid(101), dayPart: 'pm' }),
      ]),
    });
    renderApp('/leave?tab=all');
    expect(
      await screen.findByRole('button', { name: `${CANCEL_BEN}, Morning` }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `${CANCEL_BEN}, Afternoon` })).toBeInTheDocument();
  });

  it('sends nothing when the request is kept', async () => {
    const api = everyone();
    const user = renderApp('/leave?tab=all');
    const opener = await screen.findByRole('button', { name: CANCEL_BEN });
    await user.click(opener);
    const dialog = screen.getByRole('alertdialog', { name: 'Cancel this request?' });
    expect(dialog).toHaveAccessibleDescription(
      'Ben Tan, Vacation, Jan 4, 2027 to Jan 6, 2027. Any days charged return to their balance.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Keep request' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(opener).toHaveFocus());
    expect(api.sent(`POST /leave-requests/${uuid(100)}/cancel`)).toHaveLength(0);
  });

  it('cancels once and reloads with the same filters', async () => {
    const api = everyone();
    const user = renderApp('/leave?tab=all');
    await screen.findByRole('button', { name: CANCEL_BEN });
    await user.selectOptions(screen.getByLabelText('Status'), 'Pending');
    await user.click(await screen.findByRole('button', { name: CANCEL_BEN }));
    const before = api.sent('GET /leave-requests').length;
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel request' }),
    );
    expect(await screen.findByText('Leave request cancelled.')).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CANCEL_BEN })).not.toBeInTheDocument();
    const sent = api.sent(`POST /leave-requests/${uuid(100)}/cancel`);
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toEqual({});
    const lists = api.sent('GET /leave-requests');
    expect(lists).toHaveLength(before + 1);
    expect(lists[before].query).toEqual({ scope: 'company', year: '2026', status: 'pending' });
  });

  it('keeps a 409 inside the dialog and reloads the list behind it', async () => {
    const api = everyone(failure('LEAVE_NOT_CANCELLABLE'));
    const user = renderApp('/leave?tab=all');
    await user.click(await screen.findByRole('button', { name: CANCEL_BEN }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel request' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      ERROR_MESSAGES.LEAVE_NOT_CANCELLABLE,
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: CANCEL_BEN, hidden: true })).toBeNull(),
    );
    expect(api.sent('GET /leave-requests')).toHaveLength(2);
    expect(dialog).toBeInTheDocument();
    expect(screen.queryByText('Leave request cancelled.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep request' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });
});
