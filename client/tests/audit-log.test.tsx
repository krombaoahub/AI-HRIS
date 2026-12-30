import { AuditPageSchema } from '@app/shared';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, ok } from './helpers/api';
import { currentUser, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const page = AuditPageSchema.parse({
  data: [
    {
      id: uuid(400),
      at: '2026-12-29T02:10:00.000Z',
      actorId: uuid(3),
      actorName: 'Marco Cruz',
      action: 'leave.approved',
      targetId: uuid(100),
      summary: 'Approved vacation leave of Elena Garcia',
    },
  ],
  total: 51,
});

describe('audit log', () => {
  it('pages and filters, with times in the company zone', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('admin')),
      'GET /audit-log': { status: 200, body: page },
    });
    const user = renderApp('/audit-log');
    expect(await screen.findByText('Dec 29, 2026 10:10')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Page 2 of 2');
    await user.selectOptions(screen.getByLabelText('Action'), 'Leave approved');
    await waitFor(() => expect(api.sent('GET /audit-log')).toHaveLength(3));
    expect(api.sent('GET /audit-log')[2].query).toEqual({ action: 'leave.approved', page: '1' });
  });
});
