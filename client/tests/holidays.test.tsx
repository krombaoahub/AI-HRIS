import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, noContent, ok } from './helpers/api';
import { currentUser, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const holiday = { id: uuid(200), date: '2026-12-25', name: 'Christmas Day' };

describe('holidays', () => {
  it('is read-only for employees and filters by year', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /holidays': ok([holiday]),
    });
    const user = renderApp('/holidays');
    expect(await screen.findByText('Dec 25, 2026')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add holiday' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Year'), '2027');
    await screen.findByRole('table');
    expect(api.sent('GET /holidays').map((call) => call.query.year)).toEqual(['2026', '2027']);
  });

  it('deletes after confirmation', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('admin')),
      'GET /holidays': ok([holiday]),
      [`DELETE /holidays/${holiday.id}`]: noContent,
    });
    const user = renderApp('/holidays');
    await user.click(await screen.findByRole('button', { name: 'Delete Christmas Day' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete holiday?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Holiday deleted.')).toBeInTheDocument();
  });
});
