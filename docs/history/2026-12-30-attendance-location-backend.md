# Work location check for time in and time out (server)

**Date:** 2026-12-30

## Summary

- Data file version 5 adds the collection `workLocations`. The upgrade from version 4 is one self-contained function, `addWorkLocations`, so it can be renumbered.
- CRUD at `/api/v1/work-locations` for `locations.manage`, with audit entries that name no coordinates.
- Time in and time out take `TimeClockSchema` and are checked inside the same `mutate` as the change, after the state checks.
- `AttendanceToday` carries `locationRequired`, on the dashboard too.
- The position is used for the check only; it is not stored, returned or logged. The request logger already logs only method, path, status and duration.

## Affected files

- `server/src/`: `app.ts`, `controllers/attendanceController.ts`, `controllers/workLocationController.ts` (new), `routes/workLocationRoutes.ts` (new), `services/workLocationService.ts` (new), `services/attendanceService.ts`, `services/mappers.ts`, `repositories/dataStore.ts`, `repositories/upgrade.ts`
- `server/tests/`: `workLocations.test.ts` (new), `authorization.test.ts`, `redaction.test.ts`, `jsonFileDataStore.test.ts`, `schemas.test.ts`

## Rationale

As specified in `docs/ARCHITECTURE.md`, sections 3, 5.6, 5.8, 7.1 and 7.2. The check lives with the work location service so that the change to `attendanceService.ts` stays small while another branch edits the same methods.

## Validation

In `server/` with Node 14.21.3:

- `tsc --noEmit`: passed
- ESLint with `--max-warnings 0`: passed
- Build (`tsc -p tsconfig.build.json`, then `link-shared.cjs`): passed
- Vitest: 19 files, 436 tests passed

No server or seed was run against a real data file.
