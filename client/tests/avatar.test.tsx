import { BasicEmployeeSchema } from '@app/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from '@/components/Avatar';
import { mockApi, ok } from './helpers/api';
import { balances, currentUser, employee, ENGINEERING, uuid } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const VERSION = uuid(900);
const NEXT_VERSION = uuid(901);
const source = (id: string, version: string) => `/api/v1/employees/${id}/avatar?v=${version}`;

const person = (name: string, avatarVersion: string | null = null) => ({
  id: uuid(4),
  name,
  avatarVersion,
});

describe('Avatar', () => {
  it.each([
    ['Elena Garcia', 'EG'],
    ['ana maria cruz', 'AC'],
    ['Cher', 'C'],
    ['\u{1D49C}da Lovelace', '\u{1D49C}L'],
  ])('shows the initials of %s', (name, initials) => {
    const { container } = render(<Avatar person={person(name)} />);
    expect(container).toHaveTextContent(initials);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the picture, falls back when it fails and tries a new version', () => {
    const { container, rerender } = render(<Avatar person={person('Elena Garcia', VERSION)} />);
    const image = () => container.querySelector('img');
    expect(image()).toHaveAttribute('src', source(uuid(4), VERSION));
    expect(image()).toHaveAttribute('alt', '');
    expect(image()).toHaveAttribute('width', '32');
    expect(container).not.toHaveTextContent('EG');

    fireEvent.error(image() as HTMLImageElement);
    expect(image()).toBeNull();
    expect(container).toHaveTextContent('EG');

    rerender(<Avatar person={person('Elena Garcia', NEXT_VERSION)} />);
    expect(image()).toHaveAttribute('src', source(uuid(4), NEXT_VERSION));
  });

  it('appears in the directory and the details without changing button names', async () => {
    const elena = employee('employee', { avatarVersion: VERSION });
    const ben = BasicEmployeeSchema.parse({
      access: 'basic',
      id: uuid(5),
      name: 'Ben Tan',
      email: 'ben@example.com',
      position: 'QA Engineer',
      departmentId: ENGINEERING.id,
      departmentName: ENGINEERING.name,
      managerId: null,
      managerName: null,
      avatarVersion: null,
    });
    mockApi({
      'GET /auth/me': ok(currentUser('hr')),
      'GET /departments': ok([ENGINEERING]),
      'GET /employees': ok([elena, ben]),
      'GET /leave-balances': ok(balances),
    });
    const user = renderApp('/employees');

    const withPicture = await screen.findByRole('button', { name: 'Elena Garcia' });
    const withoutPicture = screen.getByRole('button', { name: 'Ben Tan' });
    expect(withPicture.closest('td')?.querySelector('img')).toHaveAttribute(
      'src',
      source(elena.id, VERSION),
    );
    expect(withoutPicture.closest('td')?.querySelector('img')).toBeNull();
    expect(withoutPicture.closest('td')).toHaveTextContent('BT');

    await user.click(withPicture);
    const dialog = screen.getByRole('dialog', { name: 'Employee details' });
    expect(dialog.querySelector('img')).toHaveAttribute('src', source(elena.id, VERSION));
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));

    await user.click(screen.getByRole('button', { name: 'Ben Tan' }));
    const other = screen.getByRole('dialog', { name: 'Employee details' });
    expect(other.querySelector('img')).toBeNull();
    expect(within(other).getByText('BT')).toBeInTheDocument();
  });
});
