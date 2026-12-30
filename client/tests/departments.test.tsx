import { ERROR_MESSAGES, NAME_MAX_LENGTH } from '@app/shared';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, ok } from './helpers/api';
import { currentUser, ENGINEERING, FINANCE, SALES } from './helpers/fixtures';
import { renderApp } from './helpers/render';

describe('departments', () => {
  it('adds a department', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([]),
      'POST /departments': ok(ENGINEERING, 201),
    });
    const user = renderApp('/departments');
    expect(await screen.findByText('No departments yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add department' }));
    const dialog = screen.getByRole('dialog', { name: 'Add department' });
    await user.type(within(dialog).getByLabelText('Name'), '  Sales ');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Department added.')).toBeInTheDocument();
    expect(api.sent('POST /departments')[0].body).toEqual({ name: 'Sales', positions: [] });
  });

  it('keeps a refused delete inside the confirmation', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      [`DELETE /departments/${ENGINEERING.id}`]: failure('DEPARTMENT_IN_USE'),
    });
    const user = renderApp('/departments');
    await user.click(await screen.findByRole('button', { name: 'Delete Engineering' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete department?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'This department still has employees or announcements',
    );
  });
});

describe('department positions', () => {
  const PUT = `PUT /departments/${ENGINEERING.id}`;

  async function open(button: string, title: string, routes: Parameters<typeof mockApi>[0] = {}) {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'POST /departments': ok(SALES, 201),
      [PUT]: ok(ENGINEERING),
      ...routes,
    });
    const user = renderApp('/departments');
    await user.click(await screen.findByRole('button', { name: button }));
    const dialog = screen.getByRole('dialog', { name: title });
    const input = within(dialog).getByLabelText('Positions');
    const click = (name: string) => user.click(within(dialog).getByRole('button', { name }));
    const added = () =>
      within(within(dialog).getByRole('list', { name: 'Added positions' }))
        .getAllByRole('listitem')
        .map((item) => item.querySelector('span')?.textContent);
    return { api, user, dialog, input, click, added };
  }
  const addDialog = () => open('Add department', 'Add department');
  const editDialog = (routes?: Parameters<typeof mockApi>[0]) =>
    open('Edit Engineering', 'Edit department', routes);

  it('shows the positions of each department, or "None"', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING, FINANCE]),
    });
    renderApp('/departments');
    expect(await screen.findByRole('columnheader', { name: 'Positions' })).toBeInTheDocument();
    expect(
      screen.getByRole('cell', {
        name: 'Engineering Manager, QA Engineer, Software Engineer, Staff',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'None' })).toBeInTheDocument();
  });

  it('adds by button and by Enter without sending anything', async () => {
    const { api, user, dialog, input, click, added } = await addDialog();
    expect(within(dialog).getByText('No positions yet.')).toBeInTheDocument();
    await user.type(input, '  Account Executive ');
    await click('Add position');
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
    await user.type(input, 'Staff{Enter}');
    expect(added()).toEqual(['Account Executive', 'Staff']);
    expect(input).toHaveFocus();
    expect(api.sent('POST /departments')).toHaveLength(0);
  });

  it('refuses a duplicate, a blank and a too long position', async () => {
    const { user, input, click, added } = await editDialog();
    await user.type(input, 'qa engineer{Enter}');
    expect(input).toHaveAccessibleDescription('This position is already in the list');
    expect(input).toHaveValue('qa engineer');
    await user.clear(input);
    await click('Add position');
    expect(input).toHaveAccessibleDescription('Position is required');
    await user.type(input, 'x'.repeat(NAME_MAX_LENGTH + 1));
    await click('Add position');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(added()).toHaveLength(ENGINEERING.positions.length);
  });

  it('removes a position, moves focus to the input and sends the whole list', async () => {
    const { api, input, click, added } = await editDialog();
    await click('Remove QA Engineer');
    expect(input).toHaveFocus();
    expect(added()).toEqual(['Engineering Manager', 'Software Engineer', 'Staff']);
    await click('Save');
    expect(await screen.findByText('Department updated.')).toBeInTheDocument();
    expect(api.sent(PUT)[0].body).toEqual({
      name: 'Engineering',
      positions: ['Engineering Manager', 'Software Engineer', 'Staff'],
    });
  });

  it('sends the text left in the input', async () => {
    const { api, user, dialog, input, click } = await addDialog();
    await user.type(within(dialog).getByLabelText('Name'), 'Sales');
    await user.type(input, 'Account Executive');
    await click('Save');
    expect(await screen.findByText('Department added.')).toBeInTheDocument();
    expect(api.sent('POST /departments')[0].body).toEqual({
      name: 'Sales',
      positions: ['Account Executive'],
    });
  });

  it('sends nothing when the text left in the input is refused', async () => {
    const { api, user, dialog, input, click } = await editDialog();
    await user.type(input, 'Staff');
    await click('Save');
    expect(input).toHaveAccessibleDescription('This position is already in the list');
    expect(dialog).toBeInTheDocument();
    expect(api.sent(PUT)).toHaveLength(0);
  });

  it('closes an unchanged form without a request', async () => {
    const { api, user, dialog, input, click } = await editDialog();
    await user.type(input, '   ');
    await click('Save');
    expect(dialog).not.toBeInTheDocument();
    expect(api.sent(PUT)).toHaveLength(0);
  });

  it('keeps the dialog and its values when a removed position is in use', async () => {
    const { dialog, click } = await editDialog({ [PUT]: failure('POSITION_IN_USE') });
    await click('Remove Staff');
    await click('Save');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      ERROR_MESSAGES.POSITION_IN_USE,
    );
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Engineering');
    expect(
      within(dialog).queryByRole('button', { name: 'Remove Staff' }),
    ).not.toBeInTheDocument();
  });
});
