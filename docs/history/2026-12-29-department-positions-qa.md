# QA: department positions and automatic manager

- **Date:** 2026-12-29
- **Scope:** merged feature "department positions and automatic manager", worktree `D:\AIDEVAGENTPROJECT\hris\.claude\worktrees\agent-aab97ac2269ed7b3c`, branch `worktree-agent-aab97ac2269ed7b3c`, commit `9937a5b` (identical to `feature/hris` at start). The main checkout and its `server/data` were not touched.
- **Contract:** `docs/ARCHITECTURE.md` sections 3 (Department positions, Automatic manager), 5.2, 5.3, 7.1, 7.2 (`schemas.test.ts`, `employees.test.ts`, `managers.test.ts`, `organization.test.ts`, `jsonFileDataStore.test.ts` version 3, `seed.test.ts`), 7.3 (employee and department dialogs).

## Commands and results

Default shell Node: v22.24.0. Node 14 runs used `C:\Users\Asus\.nvm\versions\node\v14.21.3\bin\node.exe` with `node_modules/typescript/bin/tsc` and `node_modules/vitest/vitest.mjs`.

| Package | Command | Node | Result |
|---|---|---|---|
| server | `npm run lint` | 22.24.0 | pass, exit 0 (run before and after the test edits) |
| server | `npm run typecheck` | 22.24.0 | pass, exit 0 (before and after) |
| server | `npm test` | 22.24.0 | before edits: 18 files, 333 tests passed; after edits: 18 files, 336 tests passed, exit 0 |
| server | `npm run build` | 22.24.0 | pass, exit 0 (before the test edits; test-only changes do not affect `dist/`) |
| server | `tsc --noEmit` via Node 14 | 14.21.3 | pass, exit 0 (before and after) |
| server | vitest via Node 14 | 14.21.3 | before edits: 333 passed; after edits: 18 files, 336 tests passed, exit 0 |
| client | `npm run lint` | 22.24.0 | pass, exit 0 |
| client | `npm run typecheck` | 22.24.0 | pass, exit 0 |
| client | `npm test` | 22.24.0 | 16 files, 151 tests passed, exit 0 |
| client | `npm run build` | 22.24.0 | pass, exit 0 (`tsc --noEmit && vite build`, 1962 modules) |
| client | `tsc --noEmit` via Node 14 | 14.21.3 | pass, exit 0 |
| client | vitest via Node 14 | 14.21.3 | 16 files, 151 tests passed, exit 0 |

Test runs were sequential per package. Server build and client build ran in parallel with each other, never with the server tests. No test failed on any run, so no flaky failure was seen. Each suite ran once per Node version, except the server suite on Node 22, which ran a second time after the edits.

## Gap analysis against section 7.2 and 7.3

Covered already, checked by reading the tests: `PositionsSchema` (trim, unique ignoring case, 50 and 51 entries), `managerRule` (each kind, self, inactive, hr and admin, no department), employee create and PATCH with position, department and manager rules, `DEPARTMENT_REQUIRED`, older records, the `fixed`, `choice` and `free` person rules, roles manager, hr and admin, the everyone-else cases, organization positions and `POSITION_IN_USE`, version 3 upgrade (positions, managers, loops, inactive, no audit entry, file unchanged), and the client employee and department dialogs.

Gaps found and closed (test files only):

- `server/tests/schemas.test.ts` `positions`: the position length limit is `NAME_MAX_LENGTH` = 80, but the test only used 101. Added 80 accepted and 81 refused.
- `server/tests/managers.test.ts`: a manager with a report of another role (hr in the same department) or in another department (employee in a department with no managers) was not tested to block replacement, even when a successor exists. Added: `HAS_DIRECT_REPORTS` on deactivation and demotion, then allowed once the reports move.
- `server/tests/managers.test.ts`: reactivation with the stored manager inactive and no department manager left, expected `null`. Added.
- `server/tests/managers.test.ts`: a `free` employee with a stored manager that is no longer valid. Changing only the phone is accepted, and a change of `managerId` is validated. Added.
- `server/tests/seed.test.ts`: the seed test checked the `managerRule` only for kind `fixed`. Extended to `choice` (stored manager is one of the choices) and `free` (no manager or an active one), for active people.

Not found missing: the client tests for the employee dialog (field order, Position disabled and filtered, Manager fixed, choice, free, older records, error text) and the departments dialog (add, duplicate, remove, `POSITION_IN_USE`, None) already match section 7.3. No client test was added.

Test count: server went from 333 to 336 tests (3 new `it` blocks in `managers.test.ts`). The schema and seed cases extend existing `it` blocks.

No new test exposed a production bug. All new tests pass on Node 22 and Node 14.

## Smoke test against the built server

- Data file: `C:/Users/Asus/AppData/Local/Temp/claude/s/874324842210/scratchpad/smoke-1798610225/hris.json` (temporary, new directory, deleted after the test).
- `DATA_FILE=<above> npm run seed`: exit 0, 9 demo accounts printed.
- `PORT=4177 DATA_FILE=<above> node dist/server/src/index.js`: listening on `http://127.0.0.1:4177`.
- Login as `hr` (`/api/v1/auth/login`): 200.

| Check | Expected | Result |
|---|---|---|
| `GET /departments` | positions per department | 200; Sales `["Account Executive","Sales Manager","Sales Representative","Solutions Engineer"]`, Engineering and People Operations also listed |
| POST employee, Sales, `Account Executive`, manager Sofia | 201, manager Sofia | 201, `managerId` = Sofia, `managerName` = "Sofia Lim" |
| POST employee, Sales, `Account Executive`, manager Marco | 409 `INVALID_MANAGER` | 409 `INVALID_MANAGER` |
| POST employee, Sales, `QA Engineer` (Engineering position), manager Sofia | 409 `INVALID_POSITION` | 409 `INVALID_POSITION` |
| PUT Sales without `Account Executive` (held by the new employee) | 409 `POSITION_IN_USE` | 409 `POSITION_IN_USE`; a follow-up GET shows Sales positions unchanged |

Stopping the server: `$!` from the shell did not match the listening process. `netstat` showed Windows pid 19492 on port 4177, and its command line was `node.exe dist/server/src/index.js`. Only that pid was stopped with `taskkill /PID 19492 /F`; port 4177 is free afterwards.

## Failures

None. No production code was changed.

## Follow-up

- None required for the feature.
- Note for the harness: the `$!` pid from a background Git Bash `node` is not the Windows pid. Use `netstat -ano` on the port to find the real process before stopping it.
- The client was not re-run after the test-only server edits, since it has no changes. The client build was run before the edits and is unaffected.
