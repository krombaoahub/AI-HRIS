import { ApiErrorSchema, SettingsSchema, type Settings } from '@app/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failure, mockApi, ok, type Reply } from './helpers/api';
import { attendanceToday, currentUser, entry } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const DEFAULT_ZONE = 'America/Denver';
const ZONES = [
  'Europe/London',
  'Asia/Tokyo',
  'Asia/Manila',
  'America/Argentina/Buenos_Aires',
  'America/Denver',
  'UTC',
];

const original = Object.getOwnPropertyDescriptor(Intl, 'supportedValuesOf');

/** Older browsers, and jsdom on Node 14, have no list at all. */
function stubZoneList(list: (() => string[]) | undefined) {
  Object.defineProperty(Intl, 'supportedValuesOf', {
    value: list,
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  vi.useRealTimers();
  if (original) Object.defineProperty(Intl, 'supportedValuesOf', original);
  else Reflect.deleteProperty(Intl, 'supportedValuesOf');
});

function settings(companyTimeZone: string | null, changes: Partial<Settings> = {}): Settings {
  return SettingsSchema.parse({
    companyTimeZone,
    defaultTimeZone: DEFAULT_ZONE,
    effectiveTimeZone: companyTimeZone ?? DEFAULT_ZONE,
    ...changes,
  });
}

/** `/auth/me` follows what was last saved, as the server does. */
function signedIn(stored: Settings, put?: Reply) {
  let zone = stored.effectiveTimeZone;
  return mockApi({
    'GET /auth/me': () => ok(currentUser('admin', { companyTimeZone: zone })),
    'GET /settings': ok(stored),
    'PUT /settings': ({ body }) => {
      if (put) return put;
      const saved = settings((body as { companyTimeZone: string | null }).companyTimeZone);
      zone = saved.effectiveTimeZone;
      return ok(saved);
    },
    'GET /attendance/today': ok(attendanceToday()),
    'GET /attendance': ok([entry()]),
    'GET /employees': ok([]),
  });
}

async function open() {
  const user = renderApp('/settings');
  const region = await screen.findByRole('region', { name: 'Company time zone' });
  const field = within(region).getByLabelText('Time zone');
  const save = () => user.click(within(region).getByRole('button', { name: 'Save' }));
  return { user, region, field, save };
}

const optionTexts = (element: Element) =>
  Array.from(element.querySelectorAll('option'), (option) => option.textContent);

describe('settings with a list of zones', () => {
  beforeEach(() => stubZoneList(() => ZONES));

  it('offers the server default, UTC and the zones by region', async () => {
    signedIn(settings(null));
    const { field } = await open();
    expect(field).toHaveValue('');
    expect(optionTexts(field).slice(0, 2)).toEqual([`Server default (${DEFAULT_ZONE})`, 'UTC']);
    expect(optionTexts(field).filter((text) => text === 'UTC')).toHaveLength(1);
    const groups = Array.from(field.querySelectorAll('optgroup'));
    expect(groups.map((group) => [group.label, optionTexts(group)])).toEqual([
      ['America', ['Buenos Aires (Argentina)', 'Denver']],
      ['Asia', ['Manila', 'Tokyo']],
      ['Europe', ['London']],
    ]);
    expect(screen.getByRole('option', { name: 'Manila' })).toHaveValue('Asia/Manila');
  });

  it('selects a stored zone that the list lacks', async () => {
    signedIn(settings('Asia/Calcutta'));
    const { field } = await open();
    expect(field).toHaveValue('Asia/Calcutta');
    expect(screen.getByRole('option', { name: 'Calcutta' })).toBeInTheDocument();
  });

  it('puts a name without a region under "Other", after the regions', async () => {
    signedIn(settings('EST'));
    const { field } = await open();
    expect(field).toHaveValue('EST');
    const groups = Array.from(field.querySelectorAll('optgroup'));
    expect(groups[groups.length - 1].label).toBe('Other');
    expect(optionTexts(groups[groups.length - 1])).toEqual(['EST']);
  });

  it('shows the time in the chosen zone and renews it every 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-30T06:05:00.000Z'));
    signedIn(settings(null));
    const { user, field } = await open();
    expect(field).toHaveAccessibleDescription('America/Denver: Dec 29, 2026 23:05');
    await user.selectOptions(field, 'Asia/Manila');
    expect(field).toHaveAccessibleDescription('Asia/Manila: Dec 30, 2026 14:05');
    act(() => void vi.advanceTimersByTime(60_000));
    expect(field).toHaveAccessibleDescription('Asia/Manila: Dec 30, 2026 14:06');
  });

  it('saves the full name, reloads the user and shows times in the new zone', async () => {
    const api = signedIn(settings(null));
    const { user, field, save } = await open();
    await user.selectOptions(field, 'Asia/Tokyo');
    await save();
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(api.sent('PUT /settings').map((call) => call.body)).toEqual([
      { companyTimeZone: 'Asia/Tokyo' },
    ]);
    expect(api.sent('GET /auth/me')).toHaveLength(2);
    expect(field).toHaveValue('Asia/Tokyo');

    const nav = screen.getByRole('navigation', { name: 'Main' });
    await user.click(within(nav).getByRole('link', { name: 'Attendance' }));
    const table = await screen.findByRole('table');
    // 01:00 UTC is 18:00 in Denver and 10:00 in Tokyo.
    expect(within(table).getByText(/10:00/)).toBeInTheDocument();
    expect(within(table).queryByText(/18:00/)).not.toBeInTheDocument();
  });

  it('sends null for the server default', async () => {
    const api = signedIn(settings('Asia/Manila'));
    const { user, field, save } = await open();
    await user.selectOptions(field, '');
    await save();
    await screen.findByText('Settings saved.');
    expect(api.sent('PUT /settings')[0].body).toEqual({ companyTimeZone: null });
  });

  it('sends nothing for an unchanged form', async () => {
    const api = signedIn(settings('Asia/Manila'));
    const { save } = await open();
    await save();
    expect(await screen.findByText('No changes to save.')).toBeInTheDocument();
    expect(api.sent('PUT /settings')).toHaveLength(0);
  });

  it('stays pending until the user has been reloaded', async () => {
    let finish: (reply: Reply) => void = () => undefined;
    let loads = 0;
    mockApi({
      'GET /auth/me': () => {
        loads += 1;
        if (loads === 1) return ok(currentUser('admin'));
        return new Promise<Reply>((resolve) => (finish = resolve));
      },
      'GET /settings': ok(settings(null)),
      'PUT /settings': ok(settings('UTC')),
    });
    const { user, region, field, save } = await open();
    await user.selectOptions(field, 'UTC');
    await save();
    await waitFor(() => expect(loads).toBe(2));
    expect(within(region).getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.queryByText('Settings saved.')).not.toBeInTheDocument();
    await act(async () => finish(ok(currentUser('admin', { companyTimeZone: 'UTC' }))));
    expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('shows a refused zone at the field and keeps the choice', async () => {
    const message = 'Must be a known time zone name such as Asia/Manila';
    const body = ApiErrorSchema.parse({
      status: 400,
      code: 'VALIDATION_ERROR',
      message: `companyTimeZone: ${message}`,
      details: [{ field: 'companyTimeZone', message }],
    });
    signedIn(settings(null), { status: 400, body });
    const { user, region, field, save } = await open();
    await user.selectOptions(field, 'Asia/Tokyo');
    await save();
    expect(await within(region).findByText(message)).toBeInTheDocument();
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveValue('Asia/Tokyo');
    expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('Settings saved.')).not.toBeInTheDocument();
  });

  it('shows any other failure in the form and keeps the choice', async () => {
    signedIn(settings(null), failure('INTERNAL_ERROR'));
    const { user, region, field, save } = await open();
    await user.selectOptions(field, 'Asia/Tokyo');
    await save();
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'An unexpected error occurred',
    );
    expect(field).toHaveValue('Asia/Tokyo');
  });

  it('warns about a zone the server does not know', async () => {
    signedIn(settings('Mars/Base', { effectiveTimeZone: DEFAULT_ZONE }));
    const { field, save } = await open();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The server does not know the time zone Mars/Base and uses America/Denver instead. Choose another one.',
    );
    expect(field).toHaveValue('Mars/Base');
    expect(field).not.toHaveAccessibleDescription();
    await save();
    expect(await screen.findByText('No changes to save.')).toBeInTheDocument();
  });

  it('can retry after the settings could not be loaded', async () => {
    let loads = 0;
    mockApi({
      'GET /auth/me': ok(currentUser('admin')),
      'GET /settings': () => {
        loads += 1;
        return loads === 1 ? failure('INTERNAL_ERROR') : ok(settings(null));
      },
    });
    const user = renderApp('/settings');
    await user.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByLabelText('Time zone')).toBeInTheDocument();
  });
});

describe('settings without a list of zones', () => {
  beforeEach(() => stubZoneList(undefined));

  it('has a text field with the stored name and sends null for a blank one', async () => {
    const api = signedIn(settings('Asia/Manila'));
    const { user, field, save } = await open();
    expect(field).toHaveValue('Asia/Manila');
    expect(field.tagName).toBe('INPUT');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAttribute('autocapitalize', 'none');
    expect(field).toHaveAttribute('spellcheck', 'false');
    expect(field).toHaveAccessibleDescription(
      /Enter a name such as Asia\/Manila, or leave it empty for the server default \(America\/Denver\)\./,
    );
    await user.clear(field);
    await save();
    await screen.findByText('Settings saved.');
    expect(api.sent('PUT /settings')[0].body).toEqual({ companyTimeZone: null });
  });

  it('refuses an unknown name without sending it', async () => {
    const api = signedIn(settings(null));
    const { region, field, save } = await open();
    fireEvent.change(field, { target: { value: 'Mars/Base' } });
    await save();
    expect(
      within(region).getByText('Must be a known time zone name such as Asia/Manila'),
    ).toBeInTheDocument();
    expect(api.sent('PUT /settings')).toHaveLength(0);
  });

  it('treats another letter case of the stored name as unchanged', async () => {
    const api = signedIn(settings('Asia/Manila'));
    const { field, save } = await open();
    fireEvent.change(field, { target: { value: ' asia/manila ' } });
    await save();
    expect(await screen.findByText('No changes to save.')).toBeInTheDocument();
    expect(api.sent('PUT /settings')).toHaveLength(0);
  });
});
