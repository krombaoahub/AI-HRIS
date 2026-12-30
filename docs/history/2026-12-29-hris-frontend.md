# HRIS web client

**Date:** 2026-12-29

## Summary

Built the React and TypeScript client in `client/` against `docs/ARCHITECTURE.md` and `shared/src/`:

- Sign-in, ended-session and API-down handling, forced password change, role-based sidebar and route guards.
- Dashboard with time in and out, calendar (month and list, scope switch, legend, redacted absences), leave (balances, filing, cancelling, approvals), attendance history and corrections.
- Employees (directory, management, password reset, balance adjustment), departments, announcements, holidays, audit log, profile.
- Loading, empty and error states on every data view; labelled, keyboard accessible controls; layouts from 360 px.

## Affected files

- `client/`: package, lockfile and build configuration (as given in sections 8.2 and 9.5 to 9.8).
- `client/src/api/`: the only layer that calls `fetch`; every response is parsed with a shared schema.
- `client/src/auth/`, `client/src/hooks/`: session state and data, form and dialog hooks.
- `client/src/components/`, `client/src/pages/`, `client/src/lib/`, `client/src/labels.ts`.
- `client/tests/`: 13 files; mocked `fetch` with fixtures parsed by the shared schemas.

## Rationale

- API calls, state (hooks) and presentation are kept apart, and no shared type is redeclared.
- Buttons follow the shared permission helpers and the server's `canDecide`, `canCancel` and `canManage` flags.
- Dates go through the shared helpers and `companyTimeZone`; calendar dates are formatted as UTC.

## Deviations from the pinned versions

| Package | Pinned | Used | Reason |
|---|---|---|---|
| `@radix-ui/react-dialog` | 1.3.8 | 1.3.5 | 1.3.6 to 1.3.8 use `@radix-ui/utils` 0.0.6 and later, whose `aria-hidden` module contains `??=`, which Node 14 cannot parse; every test file that rendered the app crashed |
| `@radix-ui/react-alert-dialog` | 1.2.8 | 1.2.5 | it depends on the matching Dialog version |

## Validation performed

- `npm run typecheck`: exit 0.
- `npm test`: 13 files, 76 tests passed, no warnings.
- `npm run build`: exit 0.
- `npm ls vite` shows only 4.5.14; `npm ls zod` shows only 3.23.8.
- Visual check of the built app with a temporary mock API on port 5181, in headless Edge: dashboard and month calendar at 1280 px, calendar list and employees at 360 px.

## Not verified

- No run against the real server; the smoke test of section 7.5 is still to be done after merging.
- Manual keyboard-only, reduced-motion and contrast checks, and the calendar as each demo user.

## Contract notes

- The contract lets hr and admin cancel another person's pending or approved leave, but section 6 defines no screen that lists such requests apart from pending ones awaiting a decision, so the UI offers no way to do it.
