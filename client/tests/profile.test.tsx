import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvatarImageError, prepareAvatar } from '@/lib/avatarImage';
import { failure, mockApi, ok, type Reply } from './helpers/api';
import { balances, currentUser, employee, leaveRequest, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

vi.mock('@/lib/avatarImage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/avatarImage')>()),
  prepareAvatar: vi.fn(),
}));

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

  it('shows the latest leave requests, the balances and the closest colleagues', async () => {
    const me = employee('employee', { managerId: uuid(3), managerName: 'Marco Cruz' });
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee', { user: me })),
      'GET /leave-requests': ok(
        [1, 2, 3, 4, 5, 6].map((day) =>
          leaveRequest({
            id: uuid(100 + day),
            days: day,
            status: 'approved',
            createdAt: `2026-12-0${day}T12:00:00.000Z`,
          }),
        ),
      ),
      'GET /leave-balances': ok(balances),
      'GET /employees': ok([
        me,
        employee('hr', { departmentId: null, departmentName: null }),
        employee('admin'),
        employee('manager'),
      ]),
    });
    renderApp('/profile');
    const leave = await screen.findByRole('region', { name: 'Recent leave' });
    expect(await within(leave).findByText('Vacation, 6 days')).toBeInTheDocument();
    const rows = within(leave).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('Vacation, 6 days');
    expect(rows[0]).toHaveTextContent('Approved');
    expect(within(leave).queryByText('Vacation, 1 day')).not.toBeInTheDocument();
    expect(api.sent('GET /leave-requests')[0].query).toEqual({ scope: 'mine' });

    const available = screen.getByRole('region', { name: 'Leave balances' });
    expect(await within(available).findAllByRole('listitem')).toHaveLength(3);

    const team = screen.getByRole('region', { name: 'Works with' });
    const people = await within(team).findAllByRole('listitem');
    expect(people).toHaveLength(2);
    expect(people[0]).toHaveTextContent('Marco CruzYour manager');
    expect(people[1]).toHaveTextContent('Ada Santos');
  });

  it('keeps the other blocks when one cannot be loaded', async () => {
    mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'GET /leave-requests': ok([]),
      'GET /leave-balances': failure('INTERNAL_ERROR'),
      'GET /employees': ok([employee('employee')]),
    });
    renderApp('/profile');
    expect(await screen.findByText('You have no leave requests yet.')).toBeInTheDocument();
    expect(await screen.findByText('Nobody is in your team yet.')).toBeInTheDocument();
    const available = screen.getByRole('region', { name: 'Leave balances' });
    expect(await within(available).findByRole('alert')).toBeInTheDocument();
  });

  it('opens and closes the account settings', async () => {
    mockApi({ 'GET /auth/me': ok(currentUser('employee')) });
    const user = renderApp('/profile');
    await user.click(await screen.findByRole('link', { name: 'Manage your account' }));
    expect(screen.getByLabelText('Phone')).toBeInTheDocument();
    expect(screen.getByLabelText('Current password')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Recent leave' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Back to profile' }));
    expect(screen.queryByLabelText('Phone')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recent leave' })).toBeInTheDocument();
  });

  it('saves only the phone number', async () => {
    const api = mockApi({
      'GET /auth/me': ok(currentUser('employee')),
      'PATCH /profile': ok(
        currentUser('employee', { user: employee('employee', { phone: '123' }) }),
      ),
    });
    const user = renderApp('/profile?view=account');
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

const signedIn = (avatarVersion: string | null) =>
  currentUser('employee', { user: employee('employee', { avatarVersion }) });
const source = (version: string) => `/api/v1/employees/${uuid(4)}/avatar?v=${version}`;
const OLD = uuid(900);
const NEW = uuid(901);

/** The picture section, and the sources of the pictures on the page and in the sidebar. */
async function pictureSection() {
  const section = await screen.findByRole('region', { name: 'Profile picture' });
  const sidebar = screen.getByRole('navigation', { name: 'Main' }).parentElement as HTMLElement;
  const sources = () =>
    [section, sidebar].map((place) => place.querySelector('img')?.getAttribute('src') ?? null);
  return { section, sources };
}

function choose(type = 'image/png') {
  fireEvent.change(screen.getByLabelText('Profile picture file'), {
    target: { files: [new File(['x'], 'me', { type })] },
  });
}

describe('profile picture', () => {
  beforeEach(() => {
    vi.mocked(prepareAvatar).mockResolvedValue('/9j/2Q==');
  });

  it('offers an upload without a picture', async () => {
    mockApi({ 'GET /auth/me': ok(signedIn(null)) });
    renderApp('/profile?view=account');
    const { section, sources } = await pictureSection();
    expect(within(section).getByRole('button', { name: 'Upload picture' })).toBeInTheDocument();
    expect(
      within(section).queryByRole('button', { name: 'Remove picture' }),
    ).not.toBeInTheDocument();
    expect(within(section).getByText('EG')).toBeInTheDocument();
    expect(sources()).toEqual([null, null]);
    expect(screen.getByLabelText('Profile picture file')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp',
    );
  });

  it('uploads the chosen file and updates the page and the sidebar', async () => {
    let answer: (reply: Reply) => void = () => undefined;
    const api = mockApi({
      'GET /auth/me': ok(signedIn(OLD)),
      'PUT /profile/avatar': () =>
        new Promise<Reply>((resolve) => {
          answer = resolve;
        }),
    });
    renderApp('/profile?view=account');
    const { section, sources } = await pictureSection();
    const change = within(section).getByRole('button', { name: 'Change picture' });
    const remove = within(section).getByRole('button', { name: 'Remove picture' });
    expect(sources()).toEqual([source(OLD), source(OLD)]);

    choose();
    expect(await within(section).findByText('Uploading picture...')).toHaveAttribute(
      'role',
      'status',
    );
    expect(change).toBeDisabled();
    expect(remove).toBeDisabled();
    await waitFor(() => expect(api.sent('PUT /profile/avatar')).toHaveLength(1));
    expect(api.sent('PUT /profile/avatar')[0].body).toEqual({ image: '/9j/2Q==' });

    answer(ok(signedIn(NEW)));
    expect(await screen.findByText('Profile picture updated.')).toBeInTheDocument();
    await waitFor(() => expect(change).toBeEnabled());
    expect(sources()).toEqual([source(NEW), source(NEW)]);
    expect(within(section).queryByText('Uploading picture...')).not.toBeInTheDocument();
  });

  it('shows why a file cannot be used and sends nothing', async () => {
    vi.mocked(prepareAvatar).mockRejectedValue(
      new AvatarImageError('Choose a JPEG, PNG or WebP picture.'),
    );
    const api = mockApi({ 'GET /auth/me': ok(signedIn(null)) });
    renderApp('/profile?view=account');
    const { section } = await pictureSection();
    choose('image/gif');
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      'Choose a JPEG, PNG or WebP picture.',
    );
    expect(api.sent('PUT /profile/avatar')).toHaveLength(0);
  });

  it('keeps the old picture when the server refuses the new one', async () => {
    mockApi({
      'GET /auth/me': ok(signedIn(OLD)),
      'PUT /profile/avatar': failure('INVALID_IMAGE'),
    });
    renderApp('/profile?view=account');
    const { section, sources } = await pictureSection();
    choose();
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      'The picture must be a JPEG image',
    );
    expect(sources()).toEqual([source(OLD), source(OLD)]);
  });

  it('removes the picture only after confirming', async () => {
    const api = mockApi({
      'GET /auth/me': ok(signedIn(OLD)),
      'DELETE /profile/avatar': ok(signedIn(null)),
    });
    const user = renderApp('/profile?view=account');
    const { section, sources } = await pictureSection();
    const remove = within(section).getByRole('button', { name: 'Remove picture' });

    await user.click(remove);
    let dialog = screen.getByRole('alertdialog', { name: 'Remove profile picture?' });
    expect(dialog).toHaveAccessibleDescription('Your initials will be shown instead.');
    await user.click(within(dialog).getByRole('button', { name: 'Keep picture' }));
    await waitFor(() => expect(remove).toHaveFocus());
    expect(api.sent('DELETE /profile/avatar')).toHaveLength(0);

    await user.click(remove);
    dialog = screen.getByRole('alertdialog', { name: 'Remove profile picture?' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await screen.findByText('Profile picture removed.')).toBeInTheDocument();
    expect(api.sent('DELETE /profile/avatar')).toHaveLength(1);
    expect(sources()).toEqual([null, null]);
    expect(within(section).getByText('EG')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Elena Garcia' })).toHaveFocus(),
    );
  });

  it('keeps a failed removal in the dialog', async () => {
    mockApi({
      'GET /auth/me': ok(signedIn(OLD)),
      'DELETE /profile/avatar': failure('INTERNAL_ERROR'),
    });
    const user = renderApp('/profile?view=account');
    const { section, sources } = await pictureSection();
    await user.click(within(section).getByRole('button', { name: 'Remove picture' }));
    const dialog = screen.getByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'An unexpected error occurred',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Keep picture' }));
    expect(sources()).toEqual([source(OLD), source(OLD)]);
  });
});
