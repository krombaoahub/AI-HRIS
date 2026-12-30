# HRIS web client

**Date:** 2026-12-29

## Summary

Built the React and TypeScript client in `client/` against `docs/ARCHITECTURE.md` and `shared/src/`:

- "All requests" tab for hr and admin, where they cancel other people's leave (added in the follow-up).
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

Correction: the first version of this record gave results (76 tests, typecheck, build, `npm ls`) without the Node version. The committed lockfile was version 3, so at least the install had used a newer npm, and `npm ci` failed on npm 6. Those results are not evidence for Node 14 and are replaced by the ones below. The visual check with the mock API was not repeated, and its Node version is not known.

Measured on Node 14.21.3 with npm 6.14.18:

- `npm ci`: exit 0.
- `npm ls vite` shows only 4.5.14; `npm ls zod` shows only 3.23.8.
- `npx tsc --noEmit` and `npm run typecheck`: exit 0.
- `npm test`: exit 0, 13 files, 85 tests passed.
- `npm run build`: exit 0.

## Not verified

- No run against the real server; the smoke test of section 7.5 is still to be done after merging.
- Manual keyboard-only, reduced-motion and contrast checks, and the calendar as each demo user.

## Follow-up: lockfile and "All requests"

**Date:** 2026-12-29

### Changes

- `client/package-lock.json`: regenerated with npm 6 (lockfileVersion 1). `package.json` is unchanged, and every package resolves to the same versions as before.
- `client/src/pages/leave/AllRequests.tsx`, `AllRequestsFilters.tsx`: the new tab (section 6).
- `client/src/pages/LeavePage.tsx`: adds the tab with `leave.decideAll`.
- `client/src/components/ConfirmDialog.tsx`: optional `onError`, used to reload the list on `LEAVE_NOT_CANCELLABLE`.
- `client/tests/leave.test.tsx`: the section 7.3 tests for the tab. Existing tests are unchanged.

### Rationale

This closes the gap noted in the first version, where the contract allowed the cancellation but defined no screen for it.

### Install warnings

npm 6 reports `Unsupported engine` for `node-releases@2.0.71` (data used by autoprefixer) and `postcss-load-config@6.0.1` (used by the Tailwind command line, which this build does not call), both declaring Node 18, and for `rollup@3.30.0`, which asks for npm 8. Tests and build pass with them on Node 14.

### `npm audit --production`

9 advisories (7 moderate, 2 high), all needing a major upgrade, so nothing was changed. All affected packages are in the browser bundle (checked with a source-mapped build):

| Package | Severity | Advisory | Subject |
|---|---|---|---|
| `react-router` 6.30.3 | high | GHSA-x8j4-g9rr-8j87 | ReDoS in route matching |
| `react-router` | moderate | GHSA-wrjc-x8rr-h8h6 | open redirect through backslash |
| `react-router` | moderate | GHSA-337j-9hxr-rhxg | constructor injection in SSR hydration |
| `react-router` | moderate | GHSA-7m2v-44vx-v55w | open redirect through tab character |
| `react-router`, `@remix-run/router` 1.23.2 | moderate | GHSA-2j2x-hqr9-3h42 | open redirect through `//` (counted three times) |
| `react-router-dom` 6.30.3 | moderate | GHSA-jjmj-jmhj-qwj2 | open redirect leading to XSS |
| `zod` 3.23.8 | high | GHSA-mrhx-c7xc-m3w5 | memory exhaustion validating oversized collections |

Exposure here appears low (a reading of the code, not a test of the advisories): the app uses no SSR or data router; its only redirect target from outside a constant is the path saved in history state before sign-in, which must start with a single `/`; route patterns are fixed and match in the user's own browser. The zod advisory matters more for the server, which validates untrusted input, than for the client.

## Follow-up: sign in with email or username

**Date:** 2026-12-29

### Changes

- `client/src/pages/LoginPage.tsx`: the field is "Email or username" (`type="text"`, `autocomplete="username"`, `autocapitalize="none"`, `spellcheck="false"`) and is sent as `identifier`.
- `client/src/pages/employees/employeeForm.ts`, `EmployeeFields.tsx`: "Username" after "Email" when creating and editing; an edit sends it only when changed. `USERNAME_TAKEN` uses the existing alert inside the dialog.
- `client/src/pages/employees/employeeDetails.ts`: "Username" after "Email" for full records only, which covers the details dialog and My profile.
- `client/src/pages/leave/AllRequests.tsx`: the cancel button name ends with the day part for half days.
- `client/tests/`: `auth`, `employees`, `profile`, `leave` and `helpers/fixtures.ts`. Existing assertions were changed only where the contract changed (field label, `identifier`, error message).

### Rationale

Follows the contract change for login by email or username (sections 4 to 7 of `docs/ARCHITECTURE.md`).

### Validation performed

Node 14.21.3, npm 6.14.18:

- `npm ci`: exit 0.
- `npm run typecheck` (`tsc --noEmit`): exit 0.
- `npm test`: exit 0, 13 files, 93 tests passed.
- `npm run build`: exit 0.

No run against a real server.
