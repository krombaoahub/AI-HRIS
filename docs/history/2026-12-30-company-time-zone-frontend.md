# Company time zone set by the admin: frontend (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** New Settings page (`/settings`, last sidebar link, `settings.manage` only) on which the admin chooses the company time zone or goes back to the server default. After saving, the current user is reloaded, so the next page uses the new zone and today. Follows sections 5.9, 6 and 7.3 of `docs/ARCHITECTURE.md`.
- **Rationale:** Client side of the contract in `2026-12-30-company-time-zone.md`.

## Affected files

- `client/src/api/settings.ts` (new): `getSettings`, `updateSettings`
- `client/src/lib/timeZones.ts` (new): the browser's zone list and its groups
- `client/src/hooks/useRerenderEvery.ts` (new): renews the clock in the hint
- `client/src/pages/SettingsPage.tsx`, `client/src/pages/settings/TimeZoneForm.tsx`, `TimeZoneField.tsx` (new)
- `client/src/App.tsx`, `components/navigation.ts`, `labels.ts`: route, link, audit action label
- `client/src/components/Field.tsx`: `hint` accepts any content, for the two hints of the text field
- `client/tests/settings.test.tsx` (new), `client/tests/navigation.test.tsx` (Settings added)

## Behaviour worth knowing

- A form whose value equals the stored one is treated as unchanged before it is validated, so a stored zone that the browser cannot validate still gives "No changes to save."
- "UTC" is always offered on its own and never repeated in a group.

## Validation

In `client/`, after `npm ci`:

- Default Node: `npm run lint`, `npm run typecheck` and `npm run build` pass; `npm test` passes (17 files, 174 tests).
- Node 14.21.3, called directly: `tsc --noEmit` passes; `vitest run` passes (17 files, 174 tests).
- Not done: no check in a real browser (360 px, dark mode, keyboard) and no run against the real server.
