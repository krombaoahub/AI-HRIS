# Dark and light mode toggle (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** Added a switch-style button with an animated sun and moon icon, labelled with the current theme ("Light mode" or "Dark mode"), in the sidebar, the mobile menu and the screens without a sidebar (such as sign-in).
- **Rationale:** Requested by the user. Until someone chooses, the theme follows the system setting. The choice is kept in `localStorage` (`hris-theme`), and an inline script in `index.html` applies it before first paint so dark mode does not flash white.

## Affected files

- New: `client/src/hooks/useTheme.ts`, `client/src/components/ThemeToggle.tsx`, `client/tests/theme.test.tsx`
- Theme: `client/index.html`, `client/src/styles.css`, `client/tailwind.config.cjs` (focus ring offset follows the background)
- Placement: `client/src/components/SidebarContent.tsx`, `client/src/pages/AuthShell.tsx`
- `dark:` variants for fixed colours: `AdjustBalanceForm`, `Notices`, `PasswordForm`, `TimeCard`, `HistoryTable`, `itemMeta.ts`, `DashboardAnnouncements`, `LoginPage`
- `docs/ARCHITECTURE.md`: theme rules and the config and CSS listings

## Validation (Node 14.21.3, `client/`)

- `tsc --noEmit`: pass
- `vitest run`: pass, 14 files, 99 tests (6 new)
- `vite build`: pass
- Chrome screenshots against a stub API: sign-in, dashboard and calendar toolbar in dark mode, dashboard in light mode
- Server not tested: no server or shared code changed
