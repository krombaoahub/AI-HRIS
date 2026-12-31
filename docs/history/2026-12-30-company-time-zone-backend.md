# Company time zone set by the admin: server (2026-12-30)

- **Date:** 2026-12-30
- **Summary:** The server side of the contract in `2026-12-30-company-time-zone.md`: GET and PUT `/settings` for admins, and every "today" and company-zone date now uses the admin's zone, or else the server default, from the next request on.
- **Rationale:** Requested by the user: the time zone is set by the admin, and by default it is the server's.

## Changes

- Data file version 5 with `settings.companyTimeZone`; version 4 files are upgraded on open (through `DatabaseV4Schema`) and written by the first change.
- `companyTimeZone(db, defaultTimeZone)` and `today(ctx, db)` in `services/context.ts`; services ask per request, or from the draft inside `mutate`.
- `companyTimeZone` renamed to `defaultTimeZone` in `Config`, `AppDependencies`, `ServiceContext` and the bootstrap and seed options.
- `settings.updated` audit entries; an unchanged value writes nothing, also when two equal requests arrive together.
- Start-up warning for a stored zone the server does not know.

## Affected files

- New: `server/src/{routes/settingsRoutes,controllers/settingsController,services/settingsService}.ts`, `server/tests/settings.test.ts`
- `server/src/{app,config,index,seed}.ts`, `server/src/repositories/{dataStore,upgrade}.ts`
- `server/src/services/{context,attendanceService,authService,avatarService,bootstrapService,dashboardService,leaveService,seedService}.ts`
- `server/tests/{auth,authorization,jsonFileDataStore,schemas,seed}.test.ts`, `server/tests/helpers/world.ts`

Changes to existing tests: the rename, the two new endpoints in the authorization table, and version 5 where version 4 was the current format. The fixtures of older versions no longer take `settings` from `emptyDatabase()`, so each invalid file is still invalid for its own reason; "unknown version" moved from 5 to 6.

## Validation

- `npm run lint`, `npm run typecheck`, `npm run build`: pass.
- `npm test`: 389 tests in 19 files pass (Node 22.24.0).
- Node 14.21.3, `tsc --noEmit` and `vitest run` called directly: pass, 389 tests.
- Built server on Node 14 with a temporary data file: a version 4 file opened, a chosen zone survived a restart and the file became version 5, `+08:00` was refused, and a stored `Mars/Base` logged the warning and used the default. The warning has no automated test.
