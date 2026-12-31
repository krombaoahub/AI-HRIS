# Work location check for time in and time out: client

**Date:** 2026-12-30

## Summary

- The time card asks the browser for the position when `locationRequired` is true, on the press and anew each time, and sends it with time in or time out. It shows the hint and the waiting text, reports a `GeolocationError` without sending anything and reloads the card, and sends nothing if the card is gone before the position arrives.
- `lib/geolocation.ts` is the only user of `navigator.geolocation`.
- New "Work locations" page for `locations.manage`: list, add, edit, delete, and "Use my current location".
- Navigation entry, route guard and audit action labels.

## Affected files

All under `client/`, except this record.

- New: `src/lib/geolocation.ts`, `src/api/workLocations.ts`, `src/pages/WorkLocationsPage.tsx`, `src/pages/workLocations/` (`WorkLocationDialog.tsx`, `WorkLocationTable.tsx`, `useLocateCentre.ts`)
- Changed: `src/hooks/useTimeClock.ts`, `src/components/TimeCard.tsx`, `src/api/attendance.ts`, `src/components/navigation.ts`, `src/App.tsx`, `src/labels.ts`
- Tests, new: `tests/geolocation.test.ts`, `tests/time-card-location.test.tsx`, `tests/work-locations.test.tsx`
- Tests, changed: `tests/helpers/fixtures.ts`, `tests/navigation.test.tsx`, `tests/http.test.ts`

## Rationale

Follows `docs/ARCHITECTURE.md`, sections 5.6, 6 and 7.3. The server alone decides whether a position is inside an area. The position is never kept in state, stored or shown by the time card. The page follows the patterns of Holidays.

## Validation

Node 14.21.3, in `client/`:

- `tsc --noEmit`: no errors
- `vite build`: succeeded
- `vitest run`: 19 files, 188 tests passed

Not done: a manual check in a real browser (the backend is built in parallel), including layout at 360 px and both themes.
