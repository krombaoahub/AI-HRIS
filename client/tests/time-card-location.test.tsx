import type { AttendanceToday, GeoPosition } from '@app/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentPosition, GeolocationError } from '@/lib/geolocation';
import { failure, mockApi, ok, type Reply } from './helpers/api';
import { attendanceToday, currentUser, dashboard, entry } from './helpers/fixtures';
import { renderApp } from './helpers/render';

vi.mock('@/lib/geolocation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/geolocation')>()),
  currentPosition: vi.fn(),
}));

const POSITION: GeoPosition = { latitude: 14.5547, longitude: 121.0244, accuracyMeters: 18.5 };
const WAITING = 'Checking your location. Allow access if your browser asks.';
const HINT = 'Your location is checked when you time in or out. It is not saved.';

const off = (changes: Partial<AttendanceToday> = {}) =>
  attendanceToday({ locationRequired: false, ...changes });
const on = (changes: Partial<AttendanceToday> = {}) =>
  attendanceToday({ locationRequired: true, ...changes });
const working = () => on({ state: 'working', openEntry: entry(), entries: [entry()] });

/** A position that arrives when the test says so. */
function deferred() {
  let resolve: (position: GeoPosition) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<GeoPosition>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  vi.mocked(currentPosition).mockReturnValue(promise);
  return { resolve, reject };
}

async function setup(today: () => AttendanceToday, reply: () => Reply = () => ok(today())) {
  const api = mockApi({
    'GET /auth/me': ok(currentUser('employee')),
    'GET /dashboard': () => ok(dashboard({ attendance: today() })),
    'GET /holidays': ok([]),
    'POST /attendance/time-in': reply,
    'POST /attendance/time-out': reply,
  });
  const user = renderApp('/');
  const card = await screen.findByRole('region', { name: 'Time in and out' });
  const press = (name: 'Time in' | 'Time out') =>
    user.click(within(card).getByRole('button', { name }));
  const posts = () => api.calls.filter((call) => call.method === 'POST');
  return { api, user, card, press, posts };
}

beforeEach(() => {
  vi.mocked(currentPosition).mockResolvedValue(POSITION);
});

describe('time card and location', () => {
  it('sends an empty body and never asks while no location is required', async () => {
    const { card, press, posts } = await setup(() => off());
    expect(within(card).queryByText(HINT)).not.toBeInTheDocument();
    await press('Time in');
    expect(await within(card).findByText('Timed in.')).toBeInTheDocument();
    expect(posts()[0].body).toEqual({});
    expect(currentPosition).not.toHaveBeenCalled();
  });

  it.each([
    ['Time in', '/attendance/time-in', () => on(), 'Timed in.'],
    ['Time out', '/attendance/time-out', working, 'Timed out.'],
  ] as const)('asks on the press of "%s" and sends the position', async (name, path, today, done) => {
    const position = deferred();
    const { card, press, posts } = await setup(today);
    expect(within(card).getByText(HINT)).toBeInTheDocument();
    expect(currentPosition).not.toHaveBeenCalled();
    await press(name);
    expect(within(card).getByRole('status')).toHaveTextContent(WAITING);
    expect(within(card).getByRole('button', { name })).toBeDisabled();
    expect(posts()).toHaveLength(0);
    await act(async () => position.resolve(POSITION));
    expect(await within(card).findByText(done)).toBeInTheDocument();
    expect(within(card).queryByText(WAITING)).not.toBeInTheDocument();
    expect(posts()).toEqual([expect.objectContaining({ path, body: { position: POSITION } })]);
  });

  it('asks anew on every press', async () => {
    const { card, press } = await setup(() => on());
    await press('Time in');
    await within(card).findByText('Timed in.');
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Time in' })).toBeEnabled(),
    );
    await press('Time in');
    await waitFor(() => expect(currentPosition).toHaveBeenCalledTimes(2));
  });

  it('shows why there is no position, sends nothing and reloads', async () => {
    vi.mocked(currentPosition).mockRejectedValue(new GeolocationError('Location access is blocked.'));
    const { api, card, press, posts } = await setup(() => on());
    await press('Time in');
    expect(await within(card).findByRole('alert')).toHaveTextContent('Location access is blocked.');
    await waitFor(() => expect(api.sent('GET /dashboard')).toHaveLength(2));
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Time in' })).toBeEnabled(),
    );
    expect(within(card).getByRole('alert')).toHaveTextContent('Location access is blocked.');
    expect(posts()).toHaveLength(0);
  });

  it('reloads after LOCATION_REQUIRED, so that the next press asks', async () => {
    let required = false;
    const { card, press, posts } = await setup(
      () => (required ? on() : off()),
      () => {
        if (required) return ok(on());
        required = true;
        return failure('LOCATION_REQUIRED');
      },
    );
    await press('Time in');
    expect(await within(card).findByRole('alert')).toHaveTextContent('Your location is needed');
    expect(await within(card).findByText(HINT)).toBeInTheDocument();
    expect(currentPosition).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(within(card).getByRole('button', { name: 'Time in' })).toBeEnabled(),
    );
    await press('Time in');
    expect(await within(card).findByText('Timed in.')).toBeInTheDocument();
    expect(within(card).queryByRole('alert')).not.toBeInTheDocument();
    expect(posts().map((call) => call.body)).toEqual([{}, { position: POSITION }]);
  });

  it('explains that the person is outside', async () => {
    const { api, card, press } = await setup(
      () => on(),
      () => failure('OUTSIDE_WORK_LOCATION'),
    );
    await press('Time in');
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'You are outside the allowed work area.',
    );
    await waitFor(() => expect(api.sent('GET /dashboard')).toHaveLength(2));
  });

  it.each(['arrives', 'fails'])(
    'sends nothing when the position %s after leaving the page',
    async (outcome) => {
      const position = deferred();
      const { api, user, press, posts } = await setup(() => on());
      await press('Time in');
      await user.click(screen.getByRole('link', { name: 'Holidays' }));
      await screen.findByRole('heading', { level: 1, name: 'Holidays' });
      await act(async () => {
        if (outcome === 'arrives') position.resolve(POSITION);
        else position.reject(new GeolocationError('Too late'));
      });
      expect(posts()).toHaveLength(0);
      expect(api.sent('GET /dashboard')).toHaveLength(1);
    },
  );
});
