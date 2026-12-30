import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok } from './helpers/api';
import { announcement, currentUser, ENGINEERING } from './helpers/fixtures';
import { renderApp } from './helpers/render';

function setup(role: 'employee' | 'manager' | 'hr') {
  const api = mockApi({
    'GET /auth/me': ok(currentUser(role)),
    'GET /departments': ok([ENGINEERING]),
    'GET /announcements': ok([announcement()]),
    'POST /announcements': ok(announcement(), 201),
  });
  const user = renderApp('/announcements');
  return { api, user };
}

describe('announcements', () => {
  it('has no management for employees', async () => {
    setup('employee');
    expect(await screen.findByText('Year-end party')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add announcement' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument();
  });

  it('fixes a manager to their own department', async () => {
    const { api, user } = setup('manager');
    await user.click(await screen.findByRole('button', { name: 'Add announcement' }));
    const dialog = screen.getByRole('dialog', { name: 'Add announcement' });
    expect(within(dialog).queryByLabelText('Audience')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Title'), 'Standup');
    await user.type(within(dialog).getByLabelText('Message'), 'At nine');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Announcement added.')).toBeInTheDocument();
    expect(api.sent('POST /announcements')[0].body).toEqual({
      title: 'Standup',
      body: 'At nine',
      audience: { type: 'departments', departmentIds: [ENGINEERING.id] },
      startDate: null,
      endDate: null,
    });
  });

  it('lets HR choose roles and requires at least one', async () => {
    const { api, user } = setup('hr');
    await user.click(await screen.findByRole('button', { name: 'Add announcement' }));
    const dialog = screen.getByRole('dialog', { name: 'Add announcement' });
    await user.type(within(dialog).getByLabelText('Title'), 'Review');
    await user.type(within(dialog).getByLabelText('Message'), 'Due soon');
    await user.selectOptions(within(dialog).getByLabelText('Audience'), 'Roles');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Choose at least one role')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Manager' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Announcement added.')).toBeInTheDocument();
    expect(api.sent('POST /announcements')[0].body).toMatchObject({
      audience: { type: 'roles', roles: ['manager'] },
    });
  });
});
