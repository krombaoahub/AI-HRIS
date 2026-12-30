import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, ok } from './helpers/api';
import { currentUser, ENGINEERING } from './helpers/fixtures';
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
    expect(api.sent('POST /departments')[0].body).toEqual({ name: 'Sales' });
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
