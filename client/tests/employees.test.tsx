import { BasicEmployeeSchema, ERROR_MESSAGES, type FullEmployee } from '@app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, noContent, ok } from './helpers/api';
import {
  balances,
  currentUser,
  employee,
  ENGINEERING,
  FINANCE,
  SALES,
  uuid,
} from './helpers/fixtures';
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

/** The "Manager" control is disabled until the people have loaded. */
async function managersLoaded(dialog: HTMLElement) {
  await waitFor(() => expect(within(dialog).getByLabelText('Manager')).toBeEnabled());
}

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
    expect(screen.queryByLabelText('Department')).not.toBeInTheDocument();
    expect(api.sent('GET /departments')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Add employee' })).not.toBeInTheDocument();
    expect(api.sent('GET /employees')[0].query).toEqual({});
    expect(api.sent('GET /leave-balances')).toHaveLength(0);
  });

  it('lets a manager filter by department', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('manager')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([ben]),
    });
    const user = renderApp('/employees');
    await screen.findByRole('option', { name: 'Engineering' });
    await user.selectOptions(screen.getByLabelText('Department'), ENGINEERING.id);
    await waitFor(() =>
      expect(api.sent('GET /employees').pop()?.query).toEqual({ departmentId: ENGINEERING.id }),
    );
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
    await managersLoaded(dialog);
    await user.selectOptions(within(dialog).getByLabelText('Position'), 'QA Engineer');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(`PATCH /employees/${elena.id}`)[0].body).toEqual({ position: 'QA Engineer' });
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
    await user.selectOptions(within(dialog).getByLabelText('Department'), ENGINEERING.id);
    await user.selectOptions(within(dialog).getByLabelText('Position'), 'QA Engineer');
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
    const seller = { ...elena, departmentId: SALES.id, departmentName: SALES.name };
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING, SALES]),
      'GET /employees': ok([seller, unassigned, lead]),
      [`PATCH /employees/${elena.id}`]: ok(elena),
    });
    const user = renderApp('/employees');
    await user.click(await screen.findByRole('button', { name: 'Edit Elena Garcia' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit employee' });
    const manager = within(dialog).getByRole('combobox', { name: 'Manager' });
    await managersLoaded(dialog);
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
    await managersLoaded(dialog);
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
    await managersLoaded(dialog);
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
    await managersLoaded(dialog);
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

describe('employee form: department, position and manager', () => {
  const marco = employee('manager', { position: 'Engineering Manager' });
  const nora = employee('manager', {
    id: uuid(6),
    name: 'Nora Lim',
    email: 'nora@example.com',
    username: 'nora',
    position: 'QA Engineer',
  });
  const ELENA = `PATCH /employees/${elena.id}`;

  function setup(people: FullEmployee[], routes: Parameters<typeof mockApi>[0] = {}) {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING, SALES, FINANCE]),
      'GET /employees': ok(people),
      'POST /employees': ok(elena, 201),
      [ELENA]: ok(elena),
      ...routes,
    });
    return { api, user: renderApp('/employees') };
  }

  async function open(user: ReturnType<typeof renderApp>, button: string, title: string) {
    await user.click(await screen.findByRole('button', { name: button }));
    const dialog = screen.getByRole('dialog', { name: title });
    const field = (label: string) => within(dialog).getByLabelText(label);
    const save = () => user.click(within(dialog).getByRole('button', { name: 'Save' }));
    return { dialog, field, save };
  }
  const add = (user: ReturnType<typeof renderApp>) => open(user, 'Add employee', 'Add employee');
  const edit = (user: ReturnType<typeof renderApp>) =>
    open(user, 'Edit Elena Garcia', 'Edit employee');

  const optionsOf = (select: HTMLElement) =>
    within(select)
      .getAllByRole('option')
      .map((option) => option.textContent);

  it('orders the fields', async () => {
    const { user } = setup([elena]);
    const { dialog } = await add(user);
    expect(Array.from(dialog.querySelectorAll('label'), (label) => label.textContent)).toEqual([
      'Name',
      'Email',
      'Username',
      'Role',
      'Department',
      'Position',
      'Manager',
      'Hire date',
      'Phone',
      'Temporary password',
    ]);
  });

  it('requires a department and offers only its positions', async () => {
    const { api, user } = setup([elena]);
    const { dialog, field, save } = await add(user);
    await managersLoaded(dialog);
    expect(field('Position')).toBeDisabled();
    expect(field('Position')).toHaveDisplayValue('Choose a department first');
    expect(field('Department')).toBeRequired();
    expect(optionsOf(field('Department'))).toEqual([
      'Choose a department',
      'Engineering',
      'Sales',
      'Finance',
    ]);
    await save();
    expect(field('Department')).toHaveAccessibleDescription('Department is required');
    expect(field('Position')).toHaveAccessibleDescription('Position is required');

    await user.selectOptions(field('Department'), SALES.id);
    expect(field('Position')).toBeEnabled();
    expect(optionsOf(field('Position'))).toEqual([
      'Choose a position',
      'Account Executive',
      'Staff',
    ]);
    await user.selectOptions(field('Department'), FINANCE.id);
    expect(optionsOf(field('Position'))).toEqual(['Choose a position']);
    await save();
    // The hint and the error are both linked to the field.
    expect(field('Position')).toHaveAccessibleDescription(
      'This department has no positions yet. Add them on the Departments page. Position is required',
    );
    expect(api.sent('POST /employees')).toHaveLength(0);
  });

  it('keeps a position the new department has and clears one it lacks', async () => {
    const { user } = setup([elena]);
    const { field } = await add(user);
    await user.selectOptions(field('Department'), ENGINEERING.id);
    await user.selectOptions(field('Position'), 'Staff');
    await user.selectOptions(field('Department'), SALES.id);
    expect(field('Position')).toHaveValue('Staff');
    await user.selectOptions(field('Position'), 'Account Executive');
    await user.selectOptions(field('Department'), ENGINEERING.id);
    expect(field('Position')).toHaveValue('');
  });

  it('keeps an older position selectable in the stored department', async () => {
    const { api, user } = setup([{ ...elena, position: 'Old Title' }]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    expect(field('Position')).toHaveValue('Old Title');
    expect(optionsOf(field('Position'))).toContain('Old Title');
    await user.selectOptions(field('Position'), 'Staff');
    await user.selectOptions(field('Position'), 'Old Title');
    await user.selectOptions(field('Department'), SALES.id);
    expect(optionsOf(field('Position'))).not.toContain('Old Title');
    expect(field('Position')).toHaveValue('');
    await save();
    expect(field('Position')).toHaveAccessibleDescription('Position is required');
    expect(api.sent(ELENA)).toHaveLength(0);
  });

  it('changes the phone of an older record without a department', async () => {
    const { api, user } = setup([
      { ...elena, departmentId: null, departmentName: null, position: 'Old Title' },
    ]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    expect(field('Position')).toBeDisabled();
    expect(field('Position')).toHaveDisplayValue('Old Title');
    await user.selectOptions(field('Department'), SALES.id);
    expect(field('Position')).toHaveValue('');
    await user.selectOptions(field('Department'), '');
    expect(field('Position')).toHaveDisplayValue('Old Title');
    await user.clear(field('Phone'));
    await user.type(field('Phone'), '123');
    await save();
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(ELENA)[0].body).toEqual({ phone: '123' });
  });

  it('fills in the only manager and follows the department and role', async () => {
    const { api, user } = setup([marco, hana]);
    const { dialog, field, save } = await add(user);
    await managersLoaded(dialog);
    expect(field('Manager')).toHaveTextContent('None');

    await user.selectOptions(field('Department'), ENGINEERING.id);
    expect(field('Manager')).toHaveValue('Marco Cruz');
    expect(field('Manager')).toHaveAttribute('readonly');
    expect(field('Manager')).toHaveAccessibleDescription(
      'Set automatically: the only manager of this department.',
    );
    await user.selectOptions(field('Department'), SALES.id);
    expect(field('Manager')).toHaveRole('combobox');
    expect(field('Manager')).toHaveTextContent('None');
    await user.selectOptions(field('Department'), ENGINEERING.id);
    await user.selectOptions(field('Role'), 'manager');
    expect(field('Manager')).toHaveRole('combobox');
    await user.selectOptions(field('Role'), 'employee');
    expect(field('Manager')).toHaveValue('Marco Cruz');

    await user.type(field('Name'), 'Nina Park');
    await user.type(field('Email'), 'nina@example.com');
    await user.type(field('Username'), 'nina');
    await user.selectOptions(field('Position'), 'QA Engineer');
    await user.type(field('Hire date'), '2027-01-04');
    await user.type(field('Temporary password'), 'Welcome-2027');
    await save();
    expect(await screen.findByText('Employee added.')).toBeInTheDocument();
    expect(api.sent('POST /employees')[0].body).toMatchObject({
      departmentId: ENGINEERING.id,
      position: 'QA Engineer',
      managerId: marco.id,
    });
  });

  it('requires a choice among several managers, replacing one from outside', async () => {
    const stored = { ...elena, managerId: hana.id, managerName: hana.name };
    const { api, user } = setup([stored, marco, nora, hana]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    expect(field('Manager')).toHaveTextContent('Choose a manager');
    await user.clear(field('Phone'));
    await save();
    expect(field('Manager')).toHaveAccessibleDescription('Manager is required');
    expect(field('Manager')).toHaveAttribute('aria-invalid', 'true');
    expect(api.sent(ELENA)).toHaveLength(0);

    await user.click(field('Manager'));
    const list = within(dialog).getByRole('listbox', { name: 'Manager' });
    expect(within(list).getAllByRole('option').map((o) => o.textContent?.trim())).toEqual([
      'Choose a manager',
      'Marco Cruz Engineering Manager · Engineering',
      'Nora Lim QA Engineer · Engineering',
    ]);
    await user.click(within(list).getByRole('option', { name: /Nora Lim/ }));
    // Leaving the department and coming back loses no choice.
    await user.selectOptions(field('Department'), SALES.id);
    await user.selectOptions(field('Department'), ENGINEERING.id);
    await user.selectOptions(field('Position'), 'Staff');
    expect(field('Manager')).toHaveTextContent('Nora Lim');
    await save();
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(ELENA)[0].body).toEqual({ managerId: nora.id, phone: '' });
  });

  it('asks for a choice even when nothing else changed', async () => {
    const { api, user } = setup([elena, marco, nora]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    await save();
    expect(field('Manager')).toHaveAccessibleDescription('Manager is required');
    expect(dialog).toBeInTheDocument();
    expect(api.sent(ELENA)).toHaveLength(0);
  });

  it('sends an automatic manager that differs, with only the other changes', async () => {
    const { api, user } = setup([elena, marco]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    expect(field('Manager')).toHaveValue('Marco Cruz');
    await user.clear(field('Phone'));
    await save();
    expect(await screen.findByText('Employee updated.')).toBeInTheDocument();
    expect(api.sent(ELENA)[0].body).toEqual({ managerId: marco.id, phone: '' });
  });

  it('closes an unchanged form without a request', async () => {
    const settled = { ...elena, managerId: marco.id, managerName: marco.name };
    const { api, user } = setup([settled, marco]);
    const { dialog, field, save } = await edit(user);
    await managersLoaded(dialog);
    await user.type(field('Email'), '  ');
    await save();
    expect(dialog).not.toBeInTheDocument();
    expect(api.sent(ELENA)).toHaveLength(0);
  });

  it('sends nothing while the people are not loaded', async () => {
    const stored = { ...elena, managerId: marco.id, managerName: marco.name };
    const { api, user } = setup([], {
      // The list of the page asks for a status; the one of the dialog never answers.
      'GET /employees': (call) =>
        call.query.status ? ok([stored]) : new Promise<never>(() => undefined),
    });
    const { field, save } = await edit(user);
    expect(field('Manager')).toBeDisabled();
    expect(field('Manager')).toHaveTextContent('Marco Cruz');
    await user.clear(field('Phone'));
    await save();
    expect(field('Manager')).toHaveAccessibleDescription('The managers are not loaded yet');
    expect(api.sent(ELENA)).toHaveLength(0);
  });

  it.each(['INVALID_POSITION', 'DEPARTMENT_REQUIRED', 'INVALID_MANAGER'] as const)(
    'reloads departments and people on %s and keeps the values',
    async (code) => {
      const { api, user } = setup([elena], { [ELENA]: failure(code) });
      const { dialog, field, save } = await edit(user);
      await managersLoaded(dialog);
      await user.selectOptions(field('Position'), 'QA Engineer');
      const departments = api.sent('GET /departments').length;
      const people = api.sent('GET /employees').length;
      await save();
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(ERROR_MESSAGES[code]);
      await waitFor(() => expect(api.sent('GET /departments')).toHaveLength(departments + 1));
      expect(api.sent('GET /employees')).toHaveLength(people + 1);
      expect(field('Position')).toHaveValue('QA Engineer');
    },
  );
});
