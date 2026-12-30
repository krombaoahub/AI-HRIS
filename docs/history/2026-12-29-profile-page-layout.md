# Profile page layout (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** My profile now has a banner with a large overlapping picture, the own record in a card on the left, and recent leave, leave balances and close colleagues on the right. The picture, phone and password forms moved behind "Manage your account" (`/profile?view=account`).
- **Rationale:** Requested by the user, modelled on the profile page of Jira. Sections without data in this system (documents, projects) became their HRIS counterparts. Existing endpoints are enough, so the server is unchanged. The banner is drawn with theme colours; it is not a photo and cannot be changed by the user.

## Affected files

- `client/src/pages/ProfilePage.tsx`
- New in `client/src/pages/profile/`: `ProfileBanner`, `ProfileAbout`, `ProfileOverview`, `AccountSettings`
- `client/src/components/Avatar.tsx`: size `xl`
- `client/tests/profile.test.tsx`: 3 new tests; the existing form tests open the account view
- `docs/ARCHITECTURE.md`

## Validation (Node 22.24.0, `client/`)

- `tsc --noEmit` and `vite build`: pass
- `vitest run` limited to 6 workers: pass, 16 files, 127 tests
- `vitest run` with the default number of workers failed intermittently: 2 tests (`avatar`, `employees`) in one run and 1 (`audit-log`) in another. The `audit-log` failure was the first `findBy` after rendering exceeding its 1 second limit under load
- Chrome screenshots against a stub API: profile in light and dark mode, account settings in light mode, 600 px wide in dark mode
- Server not tested: no server or shared code changed
