# Profile picture: server (2026-12-29)

- **Date:** 2026-12-29
- **Summary:** Added `PUT` and `DELETE /profile/avatar` and `GET /employees/:id/avatar`, picture storage in `<DATA_FILE>.avatars` with a cleanup at start, data file version 3 with upgrades from 1 and 2, `avatarVersion` in employee responses, and removal of old pictures by `seed --force`.
- **Rationale:** Implements the contract in `docs/ARCHITECTURE.md` for the requested profile picture.

## Affected files

- New: `server/src/controllers/avatarController.ts`, `routes/avatarRoutes.ts`, `services/avatarService.ts`, `repositories/avatarStore.ts`, `repositories/atomicFile.ts` (the write routine, moved out of `jsonFileDataStore.ts` so pictures use it too)
- Changed in `server/src/`: `app.ts`, `index.ts`, `repositories/{dataStore,memoryDataStore,jsonFileDataStore,upgrade}.ts`, `services/{authService,bootstrapService,employeeService,mappers,seedData,seedService}.ts`
- Tests: new `server/tests/avatar.test.ts` and `avatarStore.test.ts`; changed `authorization.test.ts`, `jsonFileDataStore.test.ts`, `seed.test.ts`, `helpers/world.ts`

## Interpretation

Two removals sent at once: the one that finds no picture inside `mutate` writes no audit entry and leaves `updatedAt` unchanged.

## Validation (Node 14.21.3, in `server/`)

- `tsc --noEmit`: no errors
- `vitest run`: 17 files, 272 tests passed
- Build (clean, `tsc -p tsconfig.build.json`, `link-shared`): succeeded
- Smoke test of the built server with a temporary data file: seed, upload, restart, fetch (200, then 304), unused file removed at start, delete
