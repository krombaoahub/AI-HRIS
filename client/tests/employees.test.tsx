import { BasicEmployeeSchema } from '@app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, noContent, ok } from './helpers/api';
import { balances, currentUser, employee, ENGINEERING, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const elena = employee('employee');
const ada = employee('admin');
const hana = employee('hr');
const ben = BasicEmployeeSchema.parse({
  access: 'basic',
  id: uuid(5),
  name: 'Ben Tan',
  email: 'ben@example.com',
  position: 'QA Engineer',
  departmentId: ENGINEERING.id,
  departmentName: ENGINEERING.name,
  managerId: null,
  managerName: null,
  avatarVersion: null,
});

function asHr() {
  const api = mockApi({
    'GET /auth/me': ok(currentUser('hr')),
    'GET /departments': ok([ENGINEERING]),
    'GET /employees': ok([ada, elena, hana]),
    'GET /leave-balances': ok(balances),
    [`PATCH /employees/${elena.id}`]: ok(elena),
    [`POST /employees/${elena.id}/reset-password`]: noContent,
    [`POST /employees/${elena.id}/deactivate`]: failure('EMPLOYEE_NOT_FOUND'),
  });
  const user = renderApp('/employees');
  return { api, user };
}

describe('employees', () => {
  it('gives an employee a read-only directory without hidden fields', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([ben]),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Ben Tan' }));
    const dialog = screen.getByRole('dialog', { name: 'Employee details' });
    expect(within(dialog).getByText('QA Engineer')).toBeInTheDocument();
    ['Username', 'Role', 'Phone', 'Hire date', 'Status', 'Adjust balance'].forEach((term) =>
      expect(within(dialog).queryByText(term)).not.toBeInTheDocument(),
    );
    expect(screen.queryByLabelText('Status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add employee' })).not.toBeInTheDocument();
    expect(api.sent('GET /employees')[0].query).toEqual({});
    expect(api.sent('GET /leave-balances')).toHaveLength(0);
  });

  it('limits row actions by role and for yourself', async () => {
    asHr();
    await screen.findByRole('button', { name: 'Edit Elena Garcia' });
    expect(screen.queryByRole('button', { name: 'Edit Ada Santos' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Hana Reyes' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Deactivate Hana Reyes' }),
    ).not.toBeInTheDocument();
  });

  it('searches after a pause', async () => {
    const { api, user } = asHr();
    await user.type(await screen.findByLabelText('Search'), 'ele');
    await waitFor(() => expect(api.sent('GET /employees').length).toBeGreaterThan(1));
    expect(api.sent('GET /employees').map((call) => call.query.search)).toEqual([
      undefined,
      'ele',
    ]);
  });

  it('sends only changed fields and never offers the admin role to HR', async () => {
    const { api, user } = asHr();
    await user.click(await screen.findByRole('button', { name: 'Edit Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' });
    const role = within(dialog).getByLabelText('Role');
    expect(within(role).queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument();
    const position = within(dialog).getByLabelText('Position');
    await user.clear(position);
    await user.type(position, 'Lead');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(`PATCH /employees/${elena.id}`)[0].body).toEqual({ position: 'Lead' });
  });

  it('sends the username when adding an employee', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([elena]),
      'POST /employees': ok(elena, 201),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Add employee' }));
    const dialog = screen.getByRole('dialog', { name: 'Add employee' });
    const username = within(dialog).getByLabelText('Username');
    expect(username).toHaveAttribute('type', 'text');
    expect(username).toHaveAttribute('autocomplete', 'off');
    expect(username).toHaveAttribute('autocapitalize', 'none');
    expect(username).toHaveAttribute('spellcheck', 'false');
    await user.type(within(dialog).getByLabelText('Name'), 'Nina Park');
    await user.type(within(dialog).getByLabelText('Email'), 'nina@example.com');
    await user.type(within(dialog).getByLabelText('Position'), 'Designer');
    await user.type(within(dialog).getByLabelText('Hire date'), '2027-01-04');
    await user.type(within(dialog).getByLabelText('Temporary password'), 'Welcome-2027');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(username).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByText('Username is required')).toBeInTheDocument();
    expect(api.sent('POST /employees')).toHaveLength(0);

    await user.type(username, 'Nina');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Employee added.')).toBeInTheDocument();
    expect(api.sent('POST /employees')[0].body).toMatchObject({ username: 'nina' });
  });

  it('shows position and department under each manager', async () => {
    const lead = employee('manager', { position: 'Engineering Manager' });
    const unassigned = { ...hana, position: 'HR Lead', departmentId: null, departmentName: null };
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([elena, unassigned, lead]),
      [`PATCH /employees/${elena.id}`]: ok(elena),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Edit Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' });
    const manager = within(dialog).getByRole('combobox', { name: 'Manager' });
    expect(manager).toHaveTextContent('None');
    await user.click(manager);
    await within(dialog).findByRole('option', { name: /Marco Cruz/ });
    const list = within(dialog).getByRole('listbox', { name: 'Manager' });
    expect(within(list).getAllByRole('option').map((option) => option.textContent?.trim())).toEqual([
      'None',
      'Hana Reyes HR Lead',
      'Marco Cruz Engineering Manager · Engineering',
    ]);

    await user.click(within(list).getByRole('option', { name: /Marco Cruz/ }));
    expect(list).not.toBeInTheDocument();
    expect(manager).toHaveTextContent('Marco Cruz');
    expect(manager).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(`PATCH /employees/${elena.id}`)[0].body).toEqual({ managerId: lead.id });
  });

  it('chooses a manager with the keyboard, and Escape closes only the list', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([hana, employee('manager')]),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Add employee' }));
    const dialog = screen.getByRole('dialog', { name: 'Add employee' });
    const manager = within(dialog).getByRole('combobox', { name: 'Manager' });
    const active = () =>
      document.getElementById(manager.getAttribute('aria-activedescendant') ?? '');
    manager.focus();
    await user.keyboard('{ArrowDown}');
    await within(dialog).findByRole('option', { name: /Marco Cruz/ });
    expect(active()).toHaveTextContent('None');
    await user.keyboard('{ArrowDown}');
    expect(active()).toHaveTextContent('Hana Reyes');
    await user.keyboard('{Escape}');
    expect(within(dialog).queryByRole('listbox')).not.toBeInTheDocument();
    expect(manager).toHaveTextContent('None');

    await user.keyboard('ma');
    expect(active()).toHaveTextContent('Marco Cruz');
    await user.keyboard('{Enter}');
    expect(manager).toHaveTextContent('Marco Cruz');
    await user.keyboard(' {Home} ');
    expect(manager).toHaveTextContent('None');

    await user.keyboard('{Escape}');
    expect(dialog).not.toBeInTheDocument();
  });

  it('sends only the username when only it changes', async () => {
    const { api, user } = asHr();
    await user.click(await screen.findByRole('button', { name: 'Edit Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' });
    const username = within(dialog).getByLabelText('Username');
    expect(username).toHaveValue('employee');
    await user.clear(username);
    await user.type(username, 'elena.g');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(`PATCH /employees/${elena.id}`)[0].body).toEqual({ username: 'elena.g' });
  });

  it('keeps the dialog and its values when the username is taken', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([elena]),
      [`PATCH /employees/${elena.id}`]: failure('USERNAME_TAKEN'),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Edit Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' });
    const username = within(dialog).getByLabelText('Username');
    await user.clear(username);
    await user.type(username, 'ben');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Another employee already uses this username',
    );
    expect(dialog).toBeInTheDocument();
    expect(username).toHaveValue('ben');
  });

  it('shows the username of a full record', async () => {
    const { user } = asHr();
    await user.click(await screen.findByRole('button', { name: 'Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Employee details' });
    expect(within(dialog).getByText('Username')).toBeInTheDocument();
    expect(within(dialog).getByText('employee')).toBeInTheDocument();
  });

  it('resets a password', async () => {
    const { user } = asHr();
    await user.click(await screen.findByRole('button', { name: 'Reset password Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Reset password' });
    await user.type(within(dialog).getByLabelText('Temporary password'), 'Temporary123');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Password reset.')).toBeInTheDocument();
  });

  it('closes the dialog and reloads when the record is gone', async () => {
    const { api, user } = asHr();
    await user.click(await screen.findByRole('button', { name: 'Deactivate Elena Garcia' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Employee not found');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    await waitFor(() => expect(api.sent('GET /employees')).toHaveLength(2));
  });

  it('adjusts a balance from the details dialog', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([elena]),
      'GET /leave-balances': ok(balances),
      'POST /leave-balances/adjustments': ok(balances, 201),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Employee details' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByLabelText('Days')).toHaveAttribute('aria-invalid', 'true');
    await user.type(within(dialog).getByLabelText('Days'), '-1.5');
    await user.type(within(dialog).getByLabelText('Reason'), 'Correction');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Balance updated.')).toBeInTheDocument();
    expect(api.sent('POST /leave-balances/adjustments')[0].body).toEqual({
      employeeId: elena.id,
      type: 'vacation',
      year: 2026,
      days: -1.5,
      reason: 'Correction',
    });
  });
});
