import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok } from './helpers/api';
import { currentUser, employee } from './helpers/fixtures';
import { renderApp } from './helpers/render';

describe('profile', () => {
  it('shows the own username, read-only', async () => {
    mockApi({
      'GET /auth/me': ok(
        currentUser('employee', { user: employee('employee', { username: 'elena.g' }) }),
      ),
    });
    renderApp('/profile');
    expect(await screen.findByText('Username')).toBeInTheDocument();
    expect(screen.getByText('elena.g')).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });

  it('saves only the phone number', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'PATCH /profile': ok(
        currentUser('employee', { user: employee('employee', { phone: '123' }) }),
      ),
    });
    const user = renderApp('/profile');
    const phone = await screen.findByLabelText('Phone');
    await user.clear(phone);
    await user.type(phone, 'abc');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(api.sent('PATCH /profile')).toHaveLength(0);
    await user.clear(phone);
    await user.type(phone, '123');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(api.sent('PATCH /profile')[0].body).toEqual({ phone: '123' });
  });
});
