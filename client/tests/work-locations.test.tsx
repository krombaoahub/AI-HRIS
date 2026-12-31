import { WorkLocationSchema, type GeoPosition, type WorkLocation } from '@app/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { currentPosition, GeolocationError } from '@/lib/geolocation';
import { failure, mockApi, noContent, ok, type Reply } from './helpers/api';
import { currentUser, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

vi.mock('@/lib/geolocation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/geolocation')>()),
  currentPosition: vi.fn(),
}));

const EMPTY = 'No work locations yet. People can time in and time out from anywhere.';
const ANYWHERE = 'People will then be able to time in and time out from anywhere.';

const HEAD_OFFICE = WorkLocationSchema.parse({
  id: uuid(600),
  name: 'Head office',
  latitude: 14.5547,
  longitude: 121.0244,
  radiusMeters: 150,
});
const WAREHOUSE = WorkLocationSchema.parse({ ...HEAD_OFFICE, id: uuid(601), name: 'Warehouse' });

const FOUND: GeoPosition = {
  latitude: 14.55471234567,
  longitude: -121.02439876543,
  accuracyMeters: 17.2,
};

function setup(locations: WorkLocation[] = [], saved: Reply = ok(HEAD_OFFICE, 201)) {
  const api = mockApi({
    'GET /auth/me': ok(currentUser('hr')),
    'GET /work-locations': ok(locations),
    'POST /work-locations': saved,
    [`PUT /work-locations/${HEAD_OFFICE.id}`]: saved,
    [`DELETE /work-locations/${HEAD_OFFICE.id}`]: noContent,
  });
  const user = renderApp('/work-locations');
  return { api, user };
}

async function addDialog(saved?: Reply) {
  const { api, user } = setup([], saved);
  await user.click(await screen.findByRole('button', { name: 'Add work location' }));
  const dialog = screen.getByRole('dialog', { name: 'Add work location' });
  const field = (label: string) => within(dialog).getByLabelText(label);
  const fill = (label: string, value: string) =>
    fireEvent.change(field(label), { target: { value } });
  const click = (name: string) => user.click(within(dialog).getByRole('button', { name }));
  const changes = () => api.calls.filter((call) => call.method !== 'GET');
  return { api, user, dialog, field, fill, click, changes };
}

beforeEach(() => {
  vi.mocked(currentPosition).mockResolvedValue(FOUND);
});

describe('work locations', () => {
  it('explains the check and has an empty state', async () => {
    setup();
    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    expect(
      screen.getByText(/People can time in and time out only inside one of these areas\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/only when this site is opened over HTTPS\./)).toBeInTheDocument();
  });

  it('lists the locations', async () => {
    setup([HEAD_OFFICE]);
    const table = await screen.findByRole('table');
    expect(table).toHaveTextContent('Head office');
    expect(table).toHaveTextContent('14.5547');
    expect(table).toHaveTextContent('121.0244');
    expect(table).toHaveTextContent('150 m');
    expect(screen.getByRole('button', { name: 'Edit Head office' })).toBeInTheDocument();
  });

  it('shows field errors, an empty box included, and sends nothing', async () => {
    const error = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    const { field, fill, click, changes } = await addDialog();
    expect(field('Radius in meters')).toHaveValue(100);
    fill('Radius in meters', '');
    await click('Save');
    expect(field('Name')).toHaveAccessibleDescription('Name is required');
    expect(field('Latitude')).toHaveAccessibleDescription('Latitude is required');
    expect(field('Longitude')).toHaveAccessibleDescription('Longitude is required');
    expect(field('Radius in meters')).toHaveAccessibleDescription('Radius is required');
    fill('Latitude', '91');
    fill('Radius in meters', '49');
    await click('Save');
    expect(field('Latitude')).toHaveAccessibleDescription('Latitude must be between -90 and 90');
    expect(field('Radius in meters')).toHaveAccessibleDescription(
      'Radius must be between 50 and 5000 meters',
    );
    expect(changes()).toHaveLength(0);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it('sends numbers as numbers', async () => {
    const { fill, click, changes } = await addDialog();
    fill('Name', 'Head office');
    fill('Latitude', '0');
    fill('Longitude', '-121.0244');
    await click('Save');
    expect(await screen.findByText('Work location added.')).toBeInTheDocument();
    expect(changes()[0].body).toEqual({
      name: 'Head office',
      latitude: 0,
      longitude: -121.0244,
      radiusMeters: 100,
    });
  });

  it('edits with PUT', async () => {
    const { api, user } = setup([HEAD_OFFICE], ok(HEAD_OFFICE));
    await user.click(await screen.findByRole('button', { name: 'Edit Head office' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit work location' });
    fireEvent.change(within(dialog).getByLabelText('Radius in meters'), {
      target: { value: '200' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Work location updated.')).toBeInTheDocument();
    expect(api.sent(`PUT /work-locations/${HEAD_OFFICE.id}`)[0].body).toEqual({
      name: 'Head office',
      latitude: 14.5547,
      longitude: 121.0244,
      radiusMeters: 200,
    });
  });

  it('keeps the dialog open when the name is taken', async () => {
    const { dialog, field, fill, click } = await addDialog(failure('WORK_LOCATION_NAME_TAKEN'));
    fill('Name', 'Head office');
    fill('Latitude', '14.5');
    fill('Longitude', '121');
    await click('Save');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'A work location with this name already exists',
    );
    expect(dialog).toBeInTheDocument();
    expect(field('Name')).toHaveValue('Head office');
  });

  it('fills in rounded coordinates from the current location and sends nothing', async () => {
    let resolve: (position: GeoPosition) => void = () => undefined;
    vi.mocked(currentPosition).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { dialog, field, fill, click, changes } = await addDialog();
    fill('Name', 'Head office');
    await click('Use my current location');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Finding your location...');
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(
      within(dialog).getByRole('button', { name: 'Use my current location' }),
    ).toBeDisabled();
    await act(async () => resolve(FOUND));
    expect(field('Latitude')).toHaveValue(14.554712);
    expect(field('Longitude')).toHaveValue(-121.024399);
    expect(field('Name')).toHaveValue('Head office');
    expect(field('Radius in meters')).toHaveValue(100);
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Coordinates filled in, accurate to about 18 m.',
    );
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(changes()).toHaveLength(0);
  });

  it('accepts a position exactly at the accuracy limit', async () => {
    vi.mocked(currentPosition).mockResolvedValue({ ...FOUND, accuracyMeters: 200 });
    const { field, click } = await addDialog();
    await click('Use my current location');
    await waitFor(() => expect(field('Latitude')).toHaveValue(14.554712));
  });

  it('fills in nothing from a position that is too inaccurate', async () => {
    vi.mocked(currentPosition).mockResolvedValue({ ...FOUND, accuracyMeters: 2999.4 });
    const { dialog, field, click, changes } = await addDialog();
    await click('Use my current location');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Your location is accurate only to about 3000 m. Try again on a phone or near a window, or enter the coordinates yourself.',
    );
    expect(field('Latitude')).toHaveValue(null);
    expect(field('Longitude')).toHaveValue(null);
    expect(changes()).toHaveLength(0);
  });

  it('shows why there is no position and lets the coordinates be typed', async () => {
    vi.mocked(currentPosition).mockRejectedValue(new GeolocationError('Location access is blocked.'));
    const { dialog, field, fill, click, changes } = await addDialog();
    await click('Use my current location');
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Location access is blocked.',
    );
    expect(field('Latitude')).toHaveValue(null);
    fill('Latitude', '14.5');
    expect(field('Latitude')).toHaveValue(14.5);
    expect(changes()).toHaveLength(0);
  });

  it('drops a position that arrives after the dialog is closed', async () => {
    let resolve: (position: GeoPosition) => void = () => undefined;
    vi.mocked(currentPosition).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    const { user, click } = await addDialog();
    await click('Use my current location');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(async () => resolve(FOUND));
    await user.click(screen.getByRole('button', { name: 'Add work location' }));
    expect(screen.getByLabelText('Latitude')).toHaveValue(null);
  });

  it.each([
    ['the only one', [HEAD_OFFICE], `Head office will be removed. ${ANYWHERE}`],
    ['one of two', [HEAD_OFFICE, WAREHOUSE], 'Head office will be removed.'],
  ])('deletes %s after confirmation', async (_case, locations, description) => {
    const { api, user } = setup(locations);
    await user.click(await screen.findByRole('button', { name: 'Delete Head office' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete work location?' });
    expect(dialog).toHaveAccessibleDescription(description);
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText('Work location deleted.')).toBeInTheDocument();
    expect(api.sent(`DELETE /work-locations/${HEAD_OFFICE.id}`)).toHaveLength(1);
  });
});
