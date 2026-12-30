import { readFileSync } from 'fs';
import path from 'path';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_STORAGE_KEY } from '@/hooks/useTheme';
import { failure, mockApi, ok } from './helpers/api';
import { currentUser, dashboard } from './helpers/fixtures';
import { renderApp } from './helpers/render';

const root = document.documentElement;

function reset() {
  root.classList.remove('dark');
  localStorage.clear();
}
beforeEach(reset);
afterEach(reset);

describe('theme toggle', () => {
  it('switches the theme both ways and remembers it', async () => {
    mockApi({ 'GET /auth/me': ok(currentUser('employee')), 'GET /dashboard': ok(dashboard()) });
    const user = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Light mode, switch to dark mode' }));
    expect(root).toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Open menu' }));
    const menu = screen.getByRole('dialog', { name: 'Menu' });
    await user.click(within(menu).getByRole('button', { name: 'Dark mode, switch to light mode' }));
    expect(root).not.toHaveClass('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('is available on the sign-in page and works when storage is blocked', async () => {
    mockApi({ 'GET /auth/me': failure('UNAUTHENTICATED') });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = renderApp('/login');
    await screen.findByRole('heading', { level: 1, name: 'Sign in' });
    await user.click(screen.getByRole('button', { name: 'Light mode, switch to dark mode' }));
    expect(root).toHaveClass('dark');
    expect(screen.getByRole('button', { name: 'Dark mode, switch to light mode' })).toBeInTheDocument();
  });
});

describe('initial theme script in index.html', () => {
  const html = readFileSync(path.resolve(__dirname, '../index.html'), 'utf8');
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';

  it.each([
    { stored: null, system: true, dark: true },
    { stored: null, system: false, dark: false },
    { stored: 'light', system: true, dark: false },
    { stored: 'dark', system: false, dark: true },
  ])('stored $stored, system dark $system: dark $dark', ({ stored, system, dark }) => {
    if (stored !== null) localStorage.setItem(THEME_STORAGE_KEY, stored);
    vi.stubGlobal('matchMedia', () => ({ matches: system }));
    expect(script).not.toBe('');
    new Function(script)();
    expect(root.classList.contains('dark')).toBe(dark);
  });
});
