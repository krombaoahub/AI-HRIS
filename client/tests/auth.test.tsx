import { ERROR_MESSAGES } from '@app/shared';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { failure, mockApi, noContent, ok } from './helpers/api';
import { currentUser, dashboard } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const h1 = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('sign-in and sessions', () => {
  it('redirects to sign-in and returns to the requested page afterwards', async () => {
    const api = mockApi({
      'GET /auth/me': failure('UNAUTHENTICATED'),
      'POST /auth/login': ok(currentUser('employee')),
      'GET /holidays': ok([]),
    });
    const user = renderApp('/holidays');
    await h1('Sign in');
    expect(screen.queryByText(/session has ended/i)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Email or username'), 'Employee@Example.com');
    await user.type(screen.getByLabelText('Password'), 'DemoPass123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await h1('Holidays');
    expect(api.sent('POST /auth/login')[0].body).toEqual({
      identifier: 'employee@example.com',
      password: 'DemoPass123!',
    });
  });

  it('sends a username as the identifier', async () => {
    const api = mockApi({
      'GET /auth/me': failure('UNAUTHENTICATED'),
      'POST /auth/login': ok(currentUser('employee')),
      'GET /holidays': ok([]),
    });
    const user = renderApp('/holidays');
    await h1('Sign in');
    const identifier = screen.getByLabelText('Email or username');
    expect(identifier).toHaveAttribute('type', 'text');
    expect(identifier).toHaveAttribute('autocomplete', 'username');
    expect(identifier).toHaveAttribute('autocapitalize', 'none');
    expect(identifier).toHaveAttribute('spellcheck', 'false');
    await user.type(identifier, ' Employee ');
    await user.type(screen.getByLabelText('Password'), 'DemoPass123!');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await h1('Holidays');
    expect(api.sent('POST /auth/login')[0].body).toEqual({
      identifier: 'employee',
      password: 'DemoPass123!',
    });
  });

  it('shows field errors without sending, and the server message on failure', async () => {
    const api = mockApi({
      'GET /auth/me': failure('UNAUTHENTICATED'),
      'POST /auth/login': failure('INVALID_CREDENTIALS'),
    });
    const user = renderApp('/login');
    await h1('Sign in');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Email or username')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Email or username is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(api.sent('POST /auth/login')).toHaveLength(0);

    await user.type(screen.getByLabelText('Email or username'), 'a@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email, username or password is incorrect',
    );
    expect(screen.getByLabelText('Email or username')).toHaveValue('a@example.com');
    expect(screen.getByLabelText('Password')).toHaveValue('wrong');
  });

  it('shows the throttle message and keeps the values', async () => {
    mockApi({
      'GET /auth/me': failure('UNAUTHENTICATED'),
      'POST /auth/login': failure('TOO_MANY_ATTEMPTS'),
    });
    const user = renderApp('/login');
    await h1('Sign in');
    await user.type(screen.getByLabelText('Email or username'), 'employee');
    await user.type(screen.getByLabelText('Password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.TOO_MANY_ATTEMPTS);
    expect(screen.getByLabelText('Email or username')).toHaveValue('employee');
    expect(screen.getByLabelText('Password')).toHaveValue('wrong');
  });

  it('does not treat an unreachable API as signed out', async () => {
    let up = false;
    mockApi({
      'GET /auth/me': () => (up ? ok(currentUser('employee')) : { status: 200 }),
      'GET /dashboard': ok(dashboard()),
    });
    const user = renderApp('/');
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be reached');
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    up = true;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await h1('Dashboard');
  });

  it('returns to sign-in with a message when the session ends', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /holidays': failure('UNAUTHENTICATED'),
    });
    renderApp('/holidays');
    await h1('Sign in');
    expect(screen.getByText('Your session has ended. Please sign in again.')).toBeInTheDocument();
  });

  it('replaces every page until the temporary password is changed', async () => {
    let mustChange = true;
    const api = mockApi({
      'GET /auth/me': () => ok(currentUser('employee', { mustChangePassword: mustChange })),
      'POST /auth/change-password': () => {
        mustChange = false;
        return noContent;
      },
      'GET /holidays': ok([]),
    });
    const user = renderApp('/holidays');
    await h1('Change password');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(api.sent('GET /holidays')).toHaveLength(0);

    await user.type(screen.getByLabelText('Current password'), 'Temporary123');
    await user.type(screen.getByLabelText('New password'), 'BrandNewPass1');
    await user.type(screen.getByLabelText('Confirm new password'), 'Different123');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(api.sent('POST /auth/change-password')).toHaveLength(0);

    await user.clear(screen.getByLabelText('Confirm new password'));
    await user.type(screen.getByLabelText('Confirm new password'), 'BrandNewPass1');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    await h1('Holidays');
  });

  it('stays signed in when signing out fails, and forgets the page when it works', async () => {
    let fails = true;
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'POST /auth/logout': () => (fails ? failure('INTERNAL_ERROR') : noContent),
      'GET /holidays': ok([]),
    });
    const user = renderApp('/holidays');
    await h1('Holidays');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('An unexpected error occurred');
    fails = false;
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await h1('Sign in');
    expect(screen.queryByText(/session has ended/i)).not.toBeInTheDocument();
  });

  it('reloads the user when the server demands a password change', async () => {
    let mustChange = false;
    mockApi({
      'GET /auth/me': () => ok(currentUser('employee', { mustChangePassword: mustChange })),
      'GET /holidays': () => {
        mustChange = true;
        return failure('PASSWORD_CHANGE_REQUIRED');
      },
    });
    renderApp('/holidays');
    await h1('Change password');
  });
});
