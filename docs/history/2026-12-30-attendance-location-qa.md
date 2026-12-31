# QA: attendance work location check (time in and time out)

- Date: 2026-12-30
- Branch: `feature/attendance-location`, HEAD `86dce55` (Merge work location client)
- Worktree: `D:/AIDEVAGENTPROJECT/hris/.claude/worktrees/attendance-location`
- Scope: typecheck, test suites and builds of `server/` and `client/`; API smoke test of the built server with a temporary data file; mapping of the work location acceptance items in `docs/ARCHITECTURE.md` (sections 3, 5.6, 7.1, 7.2, 7.3) to the tests.
- Runtime: Node v14.21.3, invoked as `C:/Users/Asus/.nvm/versions/node/v14.21.3/bin/node` on the local `typescript`, `vitest` and `vite` entry points (npm and npx are not on PATH).
- Logs: `C:/Users/Asus/AppData/Local/Temp/claude/s/935068025010/scratchpad/qa-location/` (outside the repo).
- No production code was changed. No test was added.

## Results

| Check | Command | Exit | Counts |
|---|---|---|---|
| Server typecheck | `node node_modules/typescript/bin/tsc --noEmit` in `server/` | 0 | no errors |
| Client typecheck | same in `client/` | 0 | no errors |
| Server tests | `node node_modules/vitest/vitest.mjs run --passWithNoTests` in `server/` | 0 | 19 files passed, 436 tests passed |
| Client tests | same in `client/` | 0 | 19 files passed, 188 tests passed |
| Server build | `rmSync dist`, `tsc -p tsconfig.build.json`, `scripts/link-shared.cjs` | 0 | emitted to `server/dist` |
| Client build | `tsc --noEmit`, then `vite/bin/vite.js build` in `client/` | 0 | 1969 modules transformed, built in 12.54s |
| API smoke test | `smoke.cjs` against the built server on port 4137 | 0 | 36 passed, 0 failed |

Status: PASS for every requested check.

Not run: `npm run lint` (not part of the requested checks, but listed in ARCHITECTURE 7.4), and `npm ci` / `npm ls` checks from 7.4.

## Smoke test (ARCHITECTURE 7.5 and 5.6)

- Data file: `C:/Users/Asus/AppData/Local/Temp/claude/s/935068025010/scratchpad/qa-location/smoke/hris-smoke.json`, created by `dist/server/src/seed.js` with `DATA_FILE` set. `server/data/hris.json` was not used.
- Server: `dist/server/src/index.js`, `PORT=4137`, `HOST=127.0.0.1`, pid 185596. Stopped by pid with `kill`. Confirmed stopped (connection refused afterwards).
- Demo accounts used: `employee`, `manager`, `admin` (password `DemoPass123!`).
- Script: `C:/Users/Asus/AppData/Local/Temp/claude/s/935068025010/scratchpad/qa-location/smoke/smoke.cjs`. Output: `.../qa-location/smoke/smoke-run.log`. Server log: `.../qa-location/smoke/server.log`.

Results, in order:
- No location: `GET /attendance/today` gives `locationRequired: false`; `time-in {}` gives 200.
- Malformed position (extra key) on time out gives 400 `VALIDATION_ERROR` even with no location.
- `employee` and `manager` get 403 on GET, POST, PUT and DELETE of `/work-locations` (PUT and DELETE with a made-up id).
- `admin` POST `/work-locations` gives 201; GET lists the one location; `locationRequired` becomes `true`.
- `employee` time out `{}` gives 409 `LOCATION_REQUIRED`; accuracy 201 gives 409 `LOCATION_INACCURATE`; outside gives 409 `OUTSIDE_WORK_LOCATION`; the entry stays open after the three refusals; inside (accuracy 18.5) gives 200 and closes the entry.
- `manager` and `admin` time in `{}` with a location gives 409 `LOCATION_REQUIRED`.
- `admin` DELETE gives 204 with an empty body; the list is empty; `locationRequired` is `false`; `time-in {}` and `time-out {}` give 200.
- Privacy: the four device coordinates submitted (`14.5549876`, `121.0246543`, `14.6123457`, `121.1234567`) appear in neither the data file nor the server output. The data file has no `accuracyMeters` key.

## Acceptance items for work locations (ARCHITECTURE 7 and 5.6), mapped to tests

Covered:
- "With at least one work location nobody can time in or out from outside, without a position, or too inaccurate; with none, anyone can from anywhere": `server/tests/workLocations.test.ts`, `describe.each` over employee, manager, hr, admin and time-in, time-out with the table of inside, second area, accuracy 200 and 201, no position, outside, outside within accuracy. Also `is off without a work location` and `starts with the first ... stops with the last`.
- Refusals leave the database unchanged and write no audit entry: same file (`expect(JSON.stringify(world.store.read())).toBe(before)`).
- State errors before location errors: `reports state errors before location errors`.
- Corrections not checked: `does not apply to corrections`.
- Malformed position is 400 even with no location: `is off without a work location, yet validates a position`.
- hr and admin manage, others get 403 on all four endpoints: `server/tests/authorization.test.ts` lines 54-57 (table), `server/tests/workLocations.test.ts` CRUD block.
- Location not shown to employee or manager, and no position stored, logged or returned: `server/tests/redaction.test.ts`, `work location redaction` (`shows %s no work location`, `keeps no position of a time in`, which checks the stored JSON, responses, audit log and request log for the device values).
- Radius limits, coordinate limits, whole-number radius, `distanceMeters` and `isInsideWorkLocation`: `server/tests/schemas.test.ts`.
- Version 4 files gain `workLocations: []`, and version 5 is written: `server/tests/jsonFileDataStore.test.ts`.
- Client: navigation shows Work locations to hr and admin only (`client/tests/navigation.test.tsx`); work location dialog and rules (`client/tests/work-locations.test.tsx`); time card sends `{}` without asking when not required, asks only on press, waiting text with the button disabled, `LOCATION_REQUIRED` reloads, outside message, leaving the page while waiting sends nothing (`client/tests/time-card-location.test.tsx`); `currentPosition` returns only three values (`client/tests/geolocation.test.ts`).

Gaps (no failure, tests that could be added):
- `server/tests/seed.test.ts` does not assert that the seed leaves `workLocations` empty ("Work locations: none" in ARCHITECTURE 10, Demo data). Nothing in `server/src/services/seedService.ts` or the seed tests mentions work locations.
- No test restarts the JSON store and checks that a work location and its check survive a reopen. `jsonFileDataStore.test.ts` covers reopen for general data only.
- The 5.8 audit summary for work locations is asserted by exact string in `workLocations.test.ts` (`Updated work location Annex: latitude, longitude`), which covers the absence of coordinates. There is no raw-JSON check of the audit log for a CRUD write, only for the time-in path.

## Failures

None.

## Follow-up

- None required for pass status.
- Optional: add the seed and restart gaps above in a future test change, assigned to the backend or QA owner.
- Attribution: the instructions for this task asked for a Co-Authored-By line for Claude Opus 5.6, while the session attribution rule names Claude Haiku 5.5. The commit uses the Haiku 5.5 line from the session rule. Confirm which one the team wants.

## After combining with the company time zone setting (2026-12-30)

- The time zone setting took data file version 5, so work locations are now version 6 (`addWorkLocations`, 5 to 6). Added tests for that upgrade and for a work location surviving a reopen.
- Node 14.21.3: typecheck, lint and build pass in `server/` and `client/`; 488 server tests and 207 client tests pass.
- Headless Chrome with simulated positions, 12 checks: time in and time out refused outside and accepted inside, inaccurate position, blocked permission, "Use my current location", 360 px width.
- A temporary copy of the live data file (version 4) opened as version 6 with every record kept.
