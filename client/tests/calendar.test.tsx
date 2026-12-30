import { CalendarSchema, type CalendarItem, type Role, type Scope } from '@app/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, ok, type Call, type Reply } from './helpers/api';
import { currentUser, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const ITEMS: CalendarItem[] = [
  {
    kind: 'holiday',
    startDate: '2026-12-25',
    endDate: '2026-12-25',
    holidayId: uuid(200),
    name: 'Christmas Day',
  },
  {
    kind: 'announcement',
    startDate: '2026-12-30',
    endDate: '2026-12-30',
    announcementId: uuid(500),
    title: 'Year-end party',
    body: 'Main hall',
  },
  {
    kind: 'leave',
    startDate: '2026-12-24',
    endDate: '2026-12-28',
    requestId: uuid(100),
    employeeId: uuid(6),
    employeeName: 'Priya Shah',
    departmentName: 'Sales',
    type: 'sick',
    status: 'pending',
    dayPart: 'am',
    days: 0.5,
    reason: 'Dentist',
  },
  {
    kind: 'absence',
    startDate: '2026-12-29',
    endDate: '2026-12-29',
    employeeId: uuid(5),
    employeeName: 'Ben Tan',
    dayPart: 'full',
  },
];

const calendar = (call: Call, items: CalendarItem[] = ITEMS): Reply =>
  ok(
    CalendarSchema.parse({
      from: call.query.from,
      to: call.query.to,
      scope: call.query.scope as Scope,
      items,
    }),
  );

function setup(role: Role = 'employee', items?: CalendarItem[]) {
  const api = mockApi({
    'GET /auth/me': ok(currentUser(role)),
    'GET /calendar': (call) => calendar(call, items),
  });
  const user = renderApp('/calendar');
  return { api, user };
}

const month = (name: string) => screen.findByRole('heading', { level: 2, name });

describe('calendar', () => {
  it.each([
    ['employee', ['My calendar', 'My team'], 'team'],
    ['manager', ['My calendar', 'My team'], 'team'],
    ['hr', ['My calendar', 'My team', 'Whole company'], 'company'],
    ['admin', ['My calendar', 'My team', 'Whole company'], 'company'],
  ] as const)('offers the scopes of %s', async (role, labels, initial) => {
    const { api } = setup(role);
    await screen.findByRole('table');
    const select = screen.getByLabelText('View');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(labels);
    expect(select).toHaveValue(initial);
    expect(api.sent('GET /calendar')[0].query.scope).toBe(initial);
  });

  it('requests whole weeks and reloads when the scope or month changes', async () => {
    const { api, user } = setup('hr');
    await screen.findByRole('table');
    await month('December 2026');
    expect(api.sent('GET /calendar')[0].query).toMatchObject({
      from: '2026-11-30',
      to: '2027-01-03',
    });
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    await user.selectOptions(screen.getByLabelText('View'), 'My calendar');
    await waitFor(() => expect(api.sent('GET /calendar')).toHaveLength(2));
    expect(api.sent('GET /calendar')[1].query.scope).toBe('mine');
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await month('January 2027');
    await user.click(screen.getByRole('button', { name: 'Today' }));
    await month('December 2026');
  });

  it('labels items, marks today and skips leave on weekends and holidays', async () => {
    setup();
    const table = await screen.findByRole('table');
    expect(within(table).getByRole('button', { name: 'Holiday: Christmas Day' })).toBeVisible();
    expect(
      within(table).getByRole('button', { name: 'Announcement: Year-end party' }),
    ).toBeVisible();
    expect(within(table).getByRole('button', { name: 'Ben Tan: On leave' })).toBeVisible();
    // Dec 24 to 28 covers a holiday and a weekend, which leaves Dec 24 and 28.
    expect(
      within(table).getAllByRole('button', { name: 'Priya Shah: Sick (morning) (pending)' }),
    ).toHaveLength(2);
    const today = table.querySelector('td[aria-current="date"]');
    expect(today).toHaveTextContent('Today');
    expect(today).toHaveTextContent('Ben Tan: On leave');
    const legend = screen.getByRole('region', { name: 'Legend' });
    ['Holiday', 'Announcement', 'Leave', 'On leave', 'Pending'].forEach((label) =>
      expect(within(legend).getByText(label)).toBeInTheDocument(),
    );
  });

  it('shows nothing but the name, dates and day part of an absence', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: 'Ben Tan: On leave' }));
    const dialog = screen.getByRole('dialog', { name: 'Ben Tan: On leave' });
    expect(within(dialog).getByText('Full day')).toBeInTheDocument();
    ['Type', 'Reason', 'Status', 'Department', 'Days'].forEach((term) =>
      expect(within(dialog).queryByText(term)).not.toBeInTheDocument(),
    );
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Ben Tan: On leave' })).toHaveFocus(),
    );
  });

  it('switches to the list after three items in a cell', async () => {
    const many: CalendarItem[] = [1, 2, 3, 4, 5].map((n) => ({
      kind: 'holiday',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      holidayId: uuid(200 + n),
      name: `Day ${n}`,
    }));
    const { user } = setup('employee', many);
    await user.click(await screen.findByRole('button', { name: '+2 more' }));
    const list = screen.getByRole('list', { name: 'Events' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('starts as a list on narrow screens and has an empty state', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    setup('employee', []);
    expect(await screen.findByText('Nothing scheduled this month.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('ignores a response that arrives after a newer one', async () => {
    let releaseSlow: () => void = () => undefined;
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /calendar': (call) => {
        if (call.query.scope !== 'company') return calendar(call, []);
        return new Promise<Reply>((resolve) => {
          releaseSlow = () => resolve(calendar(call));
        });
      },
    });
    const user = renderApp('/calendar');
    await user.selectOptions(await screen.findByLabelText('View'), 'My calendar');
    await screen.findByRole('table');
    releaseSlow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('button', { name: 'Ben Tan: On leave' })).not.toBeInTheDocument();
  });
});
